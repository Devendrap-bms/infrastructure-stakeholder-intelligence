#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Debug keyword matching for multilingual classification."""

import sys
sys.path.insert(0, '/ml-service')

from app.model_service import (
    ENVIRONMENTAL_KEYWORDS_EN, ENVIRONMENTAL_KEYWORDS_TE, ENVIRONMENTAL_KEYWORDS_TE_LATN,
    ENVIRONMENTAL_KEYWORDS_KN, ENVIRONMENTAL_KEYWORDS_KN_LATN,
    classify, detect_language
)

# Test Telugu text
telugu_text = "నీటి నాణ్యత సమస్యలు"

print("=" * 60)
print("DEBUG: Keyword matching for Telugu")
print("=" * 60)
print(f"Input text: {telugu_text}")
print(f"Input text repr: {repr(telugu_text)}")
print(f"Input text lower: {telugu_text.lower()}")
print()

print("ENVIRONMENTAL_KEYWORDS_TE (first 10):")
for kw in ENVIRONMENTAL_KEYWORDS_TE[:10]:
    print(f"  {kw!r} -> {kw.lower()!r}")
print()

print("Checking which keywords match:")
text_lower = telugu_text.lower()
for kw in ENVIRONMENTAL_KEYWORDS_TE:
    kw_lower = kw.lower()
    if kw_lower in text_lower:
        print(f"  MATCH: {kw!r}")
    elif kw in text_lower:
        print(f"  DIRECT MATCH: {kw!r}")

print()
print("Language detection result:")
print(f"  {detect_language(telugu_text)}")

print()
print("Classification result:")
print(f"  {classify(telugu_text)}")

# Now test with English
print()
print("=" * 60)
print("DEBUG: Keyword matching for English (for comparison)")
print("=" * 60)
english_text = "water quality pollution problems"
print(f"Input text: {english_text}")
print(f"Classification result: {classify(english_text)}")