"""Build the FAISS index for the crop-advisory RAG (N-07).

Reads the short ICAR/KVK-style markdown files in ``data/advisory_kb`` and writes:

  data/advisory_kb/index.faiss   cosine (inner-product) index over chunk embeddings
  data/advisory_kb/chunks.json   chunk text + source citations + build metadata
  ../../reports/metrics/advisory.json  real build/retrieval measurements

No LLM key is used or required. If the embedding model cannot be loaded, the
build still writes chunks.json with ``retrieval: "keyword"`` so that the API can
answer from the same knowledge base with a keyword scorer.

Usage: python training/build_advisory_index.py
"""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KB = ROOT / "data" / "advisory_kb"
INDEX_FILE = KB / "index.faiss"
META_FILE = KB / "chunks.json"
METRICS = ROOT.parent / "reports" / "metrics" / "advisory.json"

MODEL_NAME = os.getenv(
    "ADVISORY_EMBED_MODEL", "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
)
FALLBACK_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
MAX_CHARS = 520

SOURCE_FIELDS = {
    "Source title:": "source_title",
    "Source URL:": "source_url",
    "Publisher:": "publisher",
    "Status:": "status",
    "Language / keywords:": "keywords",
}


def parse_kb_file(path: Path) -> tuple[dict, list[dict]]:
    """Split one markdown document into cited chunks (one per ## section)."""
    meta: dict = {}
    chunks: list[dict] = []
    section_title = ""
    section_lines: list[str] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        candidate = stripped[2:].strip() if stripped.startswith("- ") else stripped
        matched_field = False
        for prefix, key in SOURCE_FIELDS.items():
            if candidate.startswith(prefix):
                meta[key] = candidate[len(prefix):].strip()
                matched_field = True
                break
        if matched_field:
            continue
        if stripped.startswith("# "):
            meta.setdefault("document_title", stripped[2:].strip())
            continue
        if stripped.startswith("## "):
            if section_lines:
                chunks.extend(_make_chunks(path.name, section_title, meta, section_lines))
            section_title = stripped[3:].strip()
            section_lines = []
            continue
        if not stripped:
            continue
        if not section_title and (stripped.startswith("-") or stripped.startswith("Status") or stripped.startswith("Publisher") or stripped.startswith("Source")):
            continue  # front-matter before the first section
        section_lines.append(stripped)
    if section_lines:
        chunks.extend(_make_chunks(path.name, section_title, meta, section_lines))
    for chunk in chunks:
        chunk["keywords"] = meta.get("keywords", "")
    return meta, chunks


def _make_chunks(file: str, title: str, meta: dict, lines: list[str]) -> list[dict]:
    """Group paragraphs into <=MAX_CHARS chunks without splitting sentences."""
    sentences = re.split(r"(?<=[.!?।])\s+", " ".join(lines))
    groups: list[str] = []
    current = ""
    for sentence in sentences:
        candidate = f"{current} {sentence}".strip()
        if current and len(candidate) > MAX_CHARS:
            groups.append(current)
            current = sentence
        else:
            current = candidate
    if current:
        groups.append(current)
    return [
        {
            "id": f"{file}#{title}#{i}",
            "file": file,
            "section": title,
            "text": text,
            "source_title": meta.get("source_title", ""),
            "source_url": meta.get("source_url", ""),
            "publisher": meta.get("publisher", ""),
        }
        for i, text in enumerate(groups)
    ]


def load_embedder() -> tuple[object, str]:
    from sentence_transformers import SentenceTransformer

    errors = []
    for name in dict.fromkeys([MODEL_NAME, FALLBACK_MODEL]):
        try:
            return SentenceTransformer(name), name
        except Exception as exc:  # offline / model not cached
            errors.append(f"{name}: {type(exc).__name__}: {exc}")
    raise RuntimeError("embedding model unavailable; " + " | ".join(errors))


def main() -> None:
    KB.mkdir(parents=True, exist_ok=True)
    documents: list[dict] = []
    chunks: list[dict] = []
    for path in sorted(KB.glob("*.md")):
        meta, file_chunks = parse_kb_file(path)
        documents.append({"file": path.name, **meta})
        chunks.extend(file_chunks)
    if not chunks:
        raise SystemExit(f"No advisory markdown files found in {KB}")

    retrieval = "keyword"
    model_used = None
    build_error = None
    smoke = {}
    try:
        import faiss
        import numpy as np

        embedder, model_used = load_embedder()
        vectors = embedder.encode([c["text"] for c in chunks], normalize_embeddings=True)
        index = faiss.IndexFlatIP(vectors.shape[1])
        index.add(np.asarray(vectors, dtype="float32"))
        faiss.write_index(index, str(INDEX_FILE))
        retrieval = "faiss"

        probe = "टमाटर early blight स्प्रे क्या करें?"
        qv = embedder.encode([probe], normalize_embeddings=True)
        scores, ids = index.search(np.asarray(qv, dtype="float32"), min(4, len(chunks)))
        smoke = {"query": probe, "top_scores": [round(float(s), 4) for s in scores[0]]}
    except Exception as exc:
        build_error = f"{type(exc).__name__}: {exc}"
        print("Embedding index unavailable, keyword fallback only:", build_error)
        INDEX_FILE.unlink(missing_ok=True)

    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "data_source": "ICAR/KVK-style DEMO SUMMARIES (not verbatim source text)",
        "documents": documents,
        "chunk_count": len(chunks),
        "retrieval": retrieval,
        "embedding_model": model_used,
        "embedding_error": build_error,
        "model_version": "advisory-rag-v1",
        "used_llm_key": False,
        "smoke_test": smoke,
    }
    META_FILE.write_text(json.dumps({"meta": payload, "chunks": chunks}, indent=2, ensure_ascii=False), encoding="utf-8")
    METRICS.parent.mkdir(parents=True, exist_ok=True)
    METRICS.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"wrote {META_FILE.name} ({len(chunks)} chunks, retrieval={retrieval}) and advisory.json")


if __name__ == "__main__":
    main()
