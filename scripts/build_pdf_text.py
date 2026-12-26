"""
Extracts the text layer of the 150 Dev/Holdout PDFs into data/benchmark/pdf_text.json.

R_GROUNDING compares invoice values with this text. The result is stored so
the web app does not need a PDF library. PDFs without a text layer (scans)
are stored as null.

Run from the repository root:  python scripts/build_pdf_text.py
"""

import json
from pathlib import Path

from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "benchmark"


def main():
    texts = {}
    for path in sorted((DATA / "pdf").glob("*/*.pdf")):
        pages = [page.extract_text() or "" for page in PdfReader(path).pages]
        texts[path.stem] = "\n".join(pages).strip() or None
    out = DATA / "pdf_text.json"
    out.write_text(json.dumps(texts, ensure_ascii=False, indent=0), encoding="utf-8")
    scans = sum(text is None for text in texts.values())
    print(f"{len(texts)} PDFs: {len(texts) - scans} with a text layer, {scans} scans without one")


if __name__ == "__main__":
    main()
