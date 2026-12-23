#!/usr/bin/env python3
"""Build a question-level index from the portal's existing PDFs."""
import json
import re
from pathlib import Path
import pymupdf

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
MAX_QUESTION_CHARS = 900

# Recognise common OU exam numbering: 1., Q1., 1), (a), a), etc.
START = re.compile(
    r"^\s*(?:(?:Q(?:uestion)?\s*)?\d{1,2}\s*[.)]|"
    r"\(?[a-h]\)\s*|[ivx]{1,5}\s*[.)])\s+",
    re.IGNORECASE,
)
QUESTION_HINT = re.compile(
    r"\b(what|why|how|explain|define|describe|discuss|derive|"
    r"compare|differentiate|distinguish|write|list|state|"
    r"illustrate|prove|calculate|design|analyse|analyze|"
    r"elaborate|give an account|mention)\b",
    re.IGNORECASE,
)

def clean_text(value):
    value = value.replace("\x00", " ")
    value = re.sub(r"[ \t]+", " ", value)
    value = re.sub(r"\n{3,}", "\n\n", value)
    return value.strip()

def extract_questions(text):
    lines = [re.sub(r"\s+", " ", line).strip() for line in text.splitlines()]
    blocks, current = [], []
    for line in lines:
        if not line:
            if current:
                current.append("")
            continue
        if START.match(line):
            if current:
                blocks.append(" ".join(current).strip())
            current = [line]
        elif current:
            current.append(line)
    if current:
        blocks.append(" ".join(current).strip())

    found = []
    seen = set()
    for block in blocks:
        block = re.sub(r"\s+", " ", block).strip(" -")
        if not (25 <= len(block) <= MAX_QUESTION_CHARS):
            continue
        # Exclude section labels and instruction-only fragments.
        if not QUESTION_HINT.search(block) and "?" not in block:
            continue
        key = re.sub(r"[^a-z0-9]+", "", block.lower())
        if key and key not in seen:
            seen.add(key)
            found.append(block)
    return found

def main():
    papers = json.loads((PUBLIC / "papers.json").read_text(encoding="utf-8"))
    questions, empty, failed = [], 0, 0
    for paper in papers:
        pdf_path = PUBLIC / paper["file"]
        if not pdf_path.is_file():
            print(f"WARNING: missing PDF: {pdf_path}")
            failed += 1
            continue
        try:
            with pymupdf.open(pdf_path) as document:
                for page_number, page in enumerate(document, start=1):
                    content = clean_text(page.get_text("text"))
                    if not content:
                        empty += 1
                        continue
                    for question in extract_questions(content):
                        questions.append({
                            "branch": paper["branch"], "semester": paper["semester"],
                            "subject": paper["subject"], "name": paper.get("name", ""),
                            "year": paper["year"], "exam_type": paper["exam_type"],
                            "file": paper["file"], "page": page_number,
                            "text": question,
                        })
        except Exception as error:
            print(f"WARNING: could not extract {paper['file']}: {error}")
            failed += 1
    payload = {
        "version": 2, "generated_from": "public/papers.json",
        "questions": questions,
        "stats": {"papers": len(papers), "indexed_questions": len(questions),
                  "empty_or_scanned_pages": empty, "failed_papers": failed},
    }
    (PUBLIC / "question-index.json").write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"PYQ question index: {len(questions)} questions from {len(papers)} papers; "
          f"{empty} empty/scanned pages; {failed} extraction failures")

if __name__ == "__main__":
    main()
