#!/usr/bin/env python3
"""Convert FARMLINK-COMPLETE-PROJECT-INFO.md to a print-ready PDF via Chrome headless."""

import html
import os
import re
import subprocess
import sys
from pathlib import Path

import markdown

ROOT = Path(__file__).resolve().parent
MD_FILE = ROOT / "FARMLINK-COMPLETE-PROJECT-INFO.md"
HTML_FILE = ROOT / "_pdf_build" / "farmlink-info.html"
PDF_FILE = ROOT / "FARMLINK-COMPLETE-PROJECT-INFO.pdf"

CHROME_CANDIDATES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
]

CSS = """
@page {
  size: A4;
  margin: 16mm 13mm 16mm 13mm;
}
* { box-sizing: border-box; }
body {
  font-family: "Segoe UI", "Helvetica Neue", Arial, "Noto Sans", sans-serif;
  font-size: 9.6pt;
  line-height: 1.55;
  color: #1f2933;
  margin: 0;
  padding: 0;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
h1 {
  font-size: 22pt;
  color: #14532d;
  border-bottom: 3px solid #16a34a;
  padding-bottom: 8px;
  margin: 0 0 6px 0;
  letter-spacing: -0.3px;
}
h2 {
  font-size: 14pt;
  color: #14532d;
  border-bottom: 1.5px solid #bbf7d0;
  padding-bottom: 5px;
  margin: 22px 0 10px 0;
  page-break-after: avoid;
  break-after: avoid;
}
h3 {
  font-size: 11.4pt;
  color: #166534;
  margin: 16px 0 7px 0;
  page-break-after: avoid;
  break-after: avoid;
}
h4 {
  font-size: 10.2pt;
  color: #1f2933;
  margin: 12px 0 6px 0;
  page-break-after: avoid;
  break-after: avoid;
}
p { margin: 6px 0; }
a { color: #15803d; text-decoration: none; }
strong { color: #111827; font-weight: 600; }
hr {
  border: none;
  border-top: 1px solid #d1d5db;
  margin: 18px 0;
}
ul, ol { margin: 6px 0 6px 0; padding-left: 20px; }
li { margin: 2px 0; }

/* ---------- Tables ---------- */
table {
  border-collapse: collapse;
  width: 100%;
  margin: 10px 0;
  font-size: 8.6pt;
  page-break-inside: auto;
}
thead { display: table-header-group; }
tr { page-break-inside: avoid; break-inside: avoid; }
th {
  background: #166534;
  color: #ffffff;
  text-align: left;
  font-weight: 600;
  padding: 5px 7px;
  border: 1px solid #14532d;
  font-size: 8.5pt;
}
td {
  padding: 4.5px 7px;
  border: 1px solid #d5dbd7;
  vertical-align: top;
}
tbody tr:nth-child(even) { background: #f4faf6; }

/* ---------- Code & diagrams ---------- */
pre {
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-left: 3px solid #16a34a;
  border-radius: 3px;
  padding: 7px 9px;
  margin: 9px 0;
  overflow: visible;
  page-break-inside: avoid;
  break-inside: avoid;
  font-size: 6.7pt;
  line-height: 1.32;
}
pre code {
  font-family: "Cascadia Mono", "Consolas", "Courier New", monospace;
  white-space: pre;
  color: #0f172a;
  font-size: 6.7pt;
  background: none;
  border: none;
  padding: 0;
}
code {
  font-family: "Cascadia Mono", "Consolas", "Courier New", monospace;
  background: #eef2f0;
  color: #b91c1c;
  padding: 1px 3.5px;
  border-radius: 2.5px;
  font-size: 8.4pt;
  word-break: break-word;
}
blockquote {
  margin: 9px 0;
  padding: 7px 11px;
  background: #f0fdf4;
  border-left: 3px solid #22c55e;
  color: #14532d;
  font-size: 9.2pt;
  page-break-inside: avoid;
}
blockquote p { margin: 3px 0; }

/* ---------- Title block ---------- */
.titleblock {
  background: linear-gradient(135deg, #14532d 0%, #166534 55%, #15803d 100%);
  color: #ffffff;
  padding: 18px 20px;
  border-radius: 6px;
  margin-bottom: 16px;
}
.titleblock h1 {
  color: #ffffff;
  border-bottom: 2px solid rgba(255,255,255,0.45);
  margin: 0 0 8px 0;
}
.titleblock p, .titleblock strong { color: #dcfce7; }
.titleblock code { background: rgba(255,255,255,0.16); color: #ffffff; }

/* ---------- Table of contents ---------- */
.toc {
  background: #f8fafc;
  border: 1px solid #d5dbd7;
  border-radius: 5px;
  padding: 12px 16px;
  margin: 14px 0 20px 0;
}
.toc > ul { columns: 2; column-gap: 26px; }
.toc ul { list-style: none; padding-left: 12px; margin: 2px 0; }
.toc > ul > li { font-weight: 600; margin: 3px 0; break-inside: avoid; }
.toc a { color: #166534; }
.toc li li { font-weight: 400; font-size: 8.8pt; }

/* ---------- Page break helpers ---------- */
.pagebreak { page-break-before: always; break-before: page; }
h2 { break-before: auto; }
"""


def find_browser() -> str:
    for c in CHROME_CANDIDATES:
        if os.path.isfile(c):
            return c
    sys.exit("No Chrome/Edge binary found.")


def build_html(md_text: str) -> str:
    md = markdown.Markdown(
        extensions=[
            "tables",
            "fenced_code",
            "attr_list",
            "sane_lists",
            "md_in_html",
            "toc",
        ],
        extension_configs={"toc": {"toc_depth": "1-2", "permalink": False}},
    )
    body = md.convert(md_text)
    toc_html = md.toc

    # Pull the leading H1 + metadata block into a styled title panel.
    m = re.match(r"\s*<h1[^>]*>(.*?)</h1>\s*(.*?)(?=<h2)", body, re.S)
    if m:
        h1, rest = m.group(1), m.group(2)
        # Split off the "### Master Reference Document..." subtitle
        rest = re.sub(r"<h3[^>]*>(.*?)</h3>", r"<p><strong>\1</strong></p>", rest, flags=re.S)
        title_panel = f'<div class="titleblock"><h1>{h1}</h1>{rest}</div>'
        body = title_panel + body[m.end():]
    else:
        title_panel = ""

    # Drop the original raw TOC list (we render our own from md.toc)
    body = re.sub(
        r"<h2[^>]*>TABLE OF CONTENTS</h2>\s*<ol>.*?</ol>",
        '<h2 id="toc">TABLE OF CONTENTS</h2><div class="toc">' + toc_html + "</div>",
        body,
        flags=re.S,
    )

    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>FarmLink — Complete Project Information</title>
<style>{CSS}</style></head>
<body>{body}</body></html>"""


def main() -> None:
    if not MD_FILE.exists():
        sys.exit(f"Missing {MD_FILE}")

    md_text = MD_FILE.read_text(encoding="utf-8")
    html_doc = build_html(md_text)

    HTML_FILE.parent.mkdir(parents=True, exist_ok=True)
    HTML_FILE.write_text(html_doc, encoding="utf-8")
    print(f"HTML written: {HTML_FILE}  ({len(html_doc):,} bytes)")

    browser = find_browser()
    if PDF_FILE.exists():
        PDF_FILE.unlink()

    cmd = [
        browser,
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--no-pdf-header-footer",
        "--run-all-compositor-stages-before-draw",
        "--virtual-time-budget=12000",
        f"--print-to-pdf={PDF_FILE}",
        HTML_FILE.as_uri(),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=180)

    if not PDF_FILE.exists():
        print("STDOUT:", res.stdout[-2000:])
        print("STDERR:", res.stderr[-2000:])
        sys.exit("PDF generation failed.")

    print(f"PDF written:  {PDF_FILE}  ({PDF_FILE.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
