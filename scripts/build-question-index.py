#!/usr/bin/env python3
"""Build a source-grounded, page-level text index from the portal's existing PDFs."""
import json
import re
from pathlib import Path
import fitz

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
MAX_CHARS_PER_PAGE = 3200

def clean_text(value):
    value = value.replace("\x00", " ")
    value = re.sub(r"[ \t]+", " ", value)
    value = re.sub(r"\n{3,}", "\n\n", value)
    return value.strip()

def main():
    papers = json.loads((PUBLIC / "papers.json").read_text(encoding="utf-8"))
    records, empty, failed = [], 0, 0
    for paper in papers:
        pdf_path = PUBLIC / paper["file"]
        if not pdf_path.is_file():
            print(f"WARNING: missing PDF: {pdf_path}")
            failed += 1
            continue
        try:
            with fitz.open(pdf_path) as document:
                for page_number, page in enumerate(document, start=1):
                    content = clean_text(page.get_text("text"))
                    if not content:
                        empty += 1
                        continue
                    records.append({
                        "branch": paper["branch"], "semester": paper["semester"],
                        "subject": paper["subject"], "name": paper.get("name", ""),
                        "year": paper["year"], "exam_type": paper["exam_type"],
                        "file": paper["file"], "page": page_number,
                        "text": content[:MAX_CHARS_PER_PAGE],
                    })
        except Exception as error:
            print(f"WARNING: could not extract {paper['file']}: {error}")
            failed += 1
    payload = {"version": 1, "generated_from": "public/papers.json", "pages": records,
               "stats": {"papers": len(papers), "indexed_pages": len(records),
                         "empty_or_scanned_pages": empty, "failed_papers": failed}}
    (PUBLIC / "question-index.json").write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"PYQ text index: {len(records)} pages from {len(papers)} papers; "
          f"{empty} empty/scanned pages; {failed} extraction failures")

if __name__ == "__main__":
    main()
