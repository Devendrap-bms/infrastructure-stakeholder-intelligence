from pathlib import Path
import re

path = Path("ml-service/data/external/paimana/processed/PAIMANA_October_2026_raw.txt")
text = path.read_text(encoding="utf-8")

pages = re.split(r"={30}\nPAGE (\d+)\n={30}\n", text)

print("=== EXTRACTION QUALITY SUMMARY ===")
print(f"Text characters: {len(text):,}")
print(f"Detected page sections: {(len(pages) - 1) // 2}")

print("\n=== FIRST PAGE: FIRST 45 NON-EMPTY LINES ===")
first_page = pages[2] if len(pages) > 2 else ""
lines = [line.rstrip() for line in first_page.splitlines() if line.strip()]
for line in lines[:45]:
    print(line[:220])

print("\n=== PAGES CONTAINING KARNATAKA ===")
matches = 0

for i in range(1, len(pages), 2):
    page_number = pages[i]
    page_text = pages[i + 1]
    if re.search(r"karnataka", page_text, re.IGNORECASE):
        matches += 1
        print(f"\n--- PDF PAGE {page_number} ---")
        relevant = [
            line.strip() for line in page_text.splitlines()
            if line.strip() and re.search(
                r"karnataka|project|highway|road|cost|progress|completion|agency|state",
                line, re.IGNORECASE
            )
        ]
        for line in relevant[:18]:
            print(line[:220])

        if matches >= 5:
            break

print(f"\nKarnataka pages inspected: {matches}")
