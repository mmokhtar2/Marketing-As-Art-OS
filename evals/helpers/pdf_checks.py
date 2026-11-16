"""ST7 checks on a PDF: clean text, and every page drawn to an image with a vision judge ruling on the Arabic.

Used by evals/test_strategy.py (the server's PDF) and evals/browser_flow.py (the report the Export button builds in
the browser). Pages are drawn with pypdfium2; a headless Chromium has no PDF viewer to screenshot."""
from __future__ import annotations

import io
from pathlib import Path

from . import judge
from .api import Blocked, ROOT

ARABIC_RANGES = ((0x0600, 0x06FF), (0x0750, 0x077F), (0xFB50, 0xFDFF), (0xFE70, 0xFEFF))
FINAL_DIR = ROOT / "evals" / "final"
QUESTION = ("This is one page of a PDF report. Is every piece of Arabic text on it rendered correctly: letters joined "
            "into words, written right to left, readable, with no empty boxes, question marks or mirrored words? "
            "Answer no if any Arabic on the page is broken.")


def has_arabic(text: str) -> bool:
    return any(lo <= ord(ch) <= hi for ch in text for lo, hi in ARABIC_RANGES)


def analyse(pdf: bytes, shot_prefix: str | None = None) -> dict:
    """{'pages', 'text', 'arabic_pages', 'broken': [str], 'shots': [Path]}. Saves page images when shot_prefix is given."""
    try:
        import pypdfium2 as pdfium
        from pypdf import PdfReader
    except ImportError as e:
        raise Blocked(f"{e.name} not installed: pip install pypdfium2 pypdf") from e
    texts = [p.extract_text() or "" for p in PdfReader(io.BytesIO(pdf)).pages]
    doc = pdfium.PdfDocument(pdf)
    assert len(doc) == len(texts) and len(doc) > 0, "PDF has no pages"
    FINAL_DIR.mkdir(parents=True, exist_ok=True)
    broken, shots, arabic_pages = [], [], 0
    for i in range(len(doc)):
        buf = io.BytesIO()
        doc[i].render(scale=1.3).to_pil().convert("RGB").save(buf, "PNG")
        if shot_prefix:
            path = FINAL_DIR / f"{shot_prefix}-p{i + 1}.png"
            path.write_bytes(buf.getvalue())
            shots.append(path)
        if not has_arabic(texts[i]):
            continue
        arabic_pages += 1
        ans = judge.ask_image_bytes(QUESTION, buf.getvalue())
        if ans["answer"] != "yes":
            broken.append(f"page {i + 1}: {ans.get('evidence', '')[:120]}")
    return {"pages": len(doc), "text": "\n".join(texts), "arabic_pages": arabic_pages, "broken": broken, "shots": shots}


def text_problems(text: str) -> list[str]:
    out = []
    if "Engine: not reported" in text:
        out.append('"Engine: not reported" in the PDF text')
    if text.count("(") != text.count(")") or text.count("[") != text.count("]"):
        out.append("mismatched brackets in the PDF text")
    return out
