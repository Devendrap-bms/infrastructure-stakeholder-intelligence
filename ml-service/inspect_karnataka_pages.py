from pathlib import Path
import re

path = Path(
    "ml-service/data/external/paimana/processed/"
    "PAIMANA_October_2026_raw.txt"
)

text = path.read_text(encoding="utf-8")

parts = re.split(
    r"={30}\nPAGE (\d+)\n={30}\n",
    text
)

print("=== ALL KARNATAKA MATCHES ===")

total = 0

for i in range(1, len(parts), 2):
    pdf_page = int(parts[i])
    page_text = parts[i + 1]

    if not re.search(r"karnataka", page_text, re.IGNORECASE):
        continue

    total += 1

    print(f"\n{'=' * 65}")
    print(f"PDF PAGE: {pdf_page}")
    print(f"{'=' * 65}")

    # Print complete page text for table inspection.
    print(page_text[:12000])

print(f"\nTotal pages containing Karnataka: {total}")
