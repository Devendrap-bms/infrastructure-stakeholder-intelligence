#!/usr/bin/env python3
import re
from pathlib import Path

text = Path('ml-service/data/external/paimana/processed/PAIMANA_October_2026_raw.txt').read_text()

# Find lines with Karnataka
for i, line in enumerate(text.splitlines()):
    if 'Karnataka' in line or 'karnataka' in line.lower():
        print(f'{i}: {repr(line[:150])}')