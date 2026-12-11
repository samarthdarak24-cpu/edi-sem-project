"""Crop advisory RAG over the local ICAR/KVK-style knowledge base (N-07).

Retrieval is FAISS + sentence-transformers when the built index is available;
otherwise the same markdown chunks are searched with a deterministic keyword
scorer. No LLM and no API key are used: the answer is an extractive snippet of
the retrieved chunks, so every dose/interval shown came from the KB itself.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

from fastapi import APIRouter
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parents[1]
KB = ROOT / "data" / "advisory_kb"
INDEX_FILE = KB / "index.faiss"
META_FILE = KB / "chunks.json"
TOP_K = 4
MODEL_VERSION = "advisory-rag-v1"

router = APIRouter(prefix="/ml", tags=["advisory"])


class AdvisoryIn(BaseModel):
    question: str
    lang: str = "hi"


STOPWORDS = {"the", "and", "for", "with", "from", "that", "this", "what", "how", "hai", "ka", "ki", "kaa", "mein", "में", "के", "की", "है"}


def _tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"\w+", text.lower()) if len(t) > 2 and t not in STOPWORDS}


def _keyword_score(question: str, chunk: dict) -> float:
    """Deterministic fallback: prefer query terms in the body/section over tags."""
    terms = _tokens(question)
    if not terms:
        return 0.0
    body = _tokens(chunk["text"])
    tags = _tokens(chunk.get("keywords", "")) | _tokens(chunk.get("section", ""))
    return round(2.0 * len(terms & body) + 0.5 * len(terms & tags), 4)


@lru_cache(maxsize=1)
def load_store() -> dict:
    """Load chunks and, when possible, the FAISS index + embedding model."""
    store: dict = {"chunks": [], "meta": {}, "retrieval": "keyword", "embedder": None, "index": None, "embedding_error": None}
    if not META_FILE.exists():
        # Graceful degradation: build chunks directly from the markdown files.
        store["chunks"] = [
            {
                "id": path.name,
                "file": path.name,
                "section": "",
                "text": path.read_text(encoding="utf-8"),
                "source_title": path.name,
                "source_url": "",
                "keywords": "",
            }
            for path in sorted(KB.glob("*.md"))
        ]
        store["meta"] = {"model_version": MODEL_VERSION, "used_llm_key": False}
        return store

    data = json.loads(META_FILE.read_text(encoding="utf-8"))
    store["chunks"] = data.get("chunks", [])
    store["meta"] = data.get("meta", {})
    if not INDEX_FILE.exists():
        return store
    try:
        import faiss
        import numpy as np
        from sentence_transformers import SentenceTransformer

        model_name = store["meta"].get("embedding_model") or "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
        store["embedder"] = SentenceTransformer(model_name)
        store["index"] = faiss.read_index(str(INDEX_FILE))
        store["retrieval"] = "faiss"
        store["np"] = np
    except Exception as exc:
        store["embedding_error"] = f"{type(exc).__name__}: {exc}"
    return store


def retrieve(question: str, top_k: int = TOP_K) -> list[tuple[dict, float]]:
    store = load_store()
    chunks = store["chunks"]
    if not chunks:
        return []
    if store["retrieval"] == "faiss" and store["index"] is not None:
        np = store["np"]
        vector = store["embedder"].encode([question], normalize_embeddings=True)
        scores, ids = store["index"].search(np.asarray(vector, dtype="float32"), min(top_k, len(chunks)))
        return [(chunks[int(i)], round(float(s), 4)) for i, s in zip(ids[0], scores[0]) if 0 <= int(i) < len(chunks)]
    ranked = sorted(((c, _keyword_score(question, c)) for c in chunks), key=lambda pair: -pair[1])
    return ranked[:top_k]


def extractive_answer(question: str, results: list[tuple[dict, float]]) -> str:
    """Return only sentences that are present in the retrieved KB chunks."""
    if not results:
        return "No advisory knowledge base loaded."
    if all(score <= 0 for _, score in results):
        return "No matching advisory found in the local ICAR/KVK knowledge base. Please rephrase or contact your KVK."
    terms = _tokens(question)
    chosen: list[str] = []

    def add(sentence: str) -> bool:
        clean = sentence.strip()
        if len(clean) < 25 or clean in chosen:
            return False
        chosen.append(clean)
        return len(chosen) >= 4 or sum(len(s) for s in chosen) > 700

    # Always lead with the highest-ranked chunk so the answer stays on topic
    # even when the question uses words that are absent from the KB.
    for sentence in re.split(r"(?<=[.!?।])\s+", results[0][0]["text"]):
        if add(sentence):
            break
    ranked: list[tuple[float, str]] = []
    for chunk, _ in results:
        for sentence in re.split(r"(?<=[.!?।])\s+", chunk["text"]):
            overlap = len(terms & _tokens(sentence))
            if overlap:
                ranked.append((overlap, sentence.strip()))
    ranked.sort(key=lambda pair: -pair[0])
    for _, sentence in ranked:
        if add(sentence):
            break
    return " ".join(chosen)[:900]


def citations(results: list[tuple[dict, float]]) -> list[dict]:
    seen: set[str] = set()
    sources: list[dict] = []
    for chunk, score in results:
        key = (chunk.get("source_title", ""), chunk.get("source_url", ""))
        if key in seen:
            continue
        seen.add(key)
        sources.append(
            {
                "title": chunk.get("source_title") or chunk.get("file", "unknown"),
                "url": chunk.get("source_url", ""),
                "file": chunk.get("file", ""),
                "section": chunk.get("section", ""),
                "score": score,
            }
        )
    return sources


def answer_advisory(question: str, lang: str = "hi") -> dict:
    results = retrieve(question)
    sources = citations(results)
    body = extractive_answer(question, results)
    citation_line = "; ".join(f"{s['title']} ({s['url']})" for s in sources if s["url"])
    answer = f"{body}\n\nSource: {citation_line}" if citation_line else body
    store = load_store()
    return {
        "answer": answer,
        "sources": sources,
        "source": sources[0]["title"] if sources else "none",
        "retrieval": store["retrieval"],
        "model_version": store["meta"].get("model_version", MODEL_VERSION),
        "used_llm": False,
        "used_llm_key": False,
        "lang": lang,
        "confidence": results[0][1] if results else 0.0,
        "embedding_error": store["embedding_error"],
    }


@router.post("/advisory")
def advisory(payload: AdvisoryIn):
    return answer_advisory(payload.question, payload.lang)
