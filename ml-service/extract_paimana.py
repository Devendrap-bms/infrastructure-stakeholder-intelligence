from pathlib import Path
from pypdf import PdfReader

pdf_path = Path("ml-service/data/external/paimana/raw/PAIMANA_October_2026.pdf")
output_path = Path("ml-service/data/external/paimana/processed/PAIMANA_October_2026_raw.txt")

if not pdf_path.exists():
    raise FileNotFoundError(f"PDF not found: {pdf_path}")

reader = PdfReader(str(pdf_path))

pages = []
for page_number, page in enumerate(reader.pages, start=1):
    text = page.extract_text(extraction_mode="layout") or ""
    pages.append(
        f"\n{'=' * 30}\nPAGE {page_number}\n{'=' * 30}\n{text}"
    )

output_path.parent.mkdir(parents=True, exist_ok=True)
output_path.write_text("\n".join(pages), encoding="utf-8")

print(f"PDF pages: {len(reader.pages)}")
print(f"Extracted characters: {sum(len(p) for p in pages)}")
print(f"Output: {output_path.resolve()}")
print(f"Output size: {output_path.stat().st_size:,} bytes")
