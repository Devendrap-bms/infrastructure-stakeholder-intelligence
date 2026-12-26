#!/usr/bin/env python
# -*- coding: utf-8 -*-
import re
import sys

# Test unicode regex patterns
telugu_unicode = re.compile(r'[ఀ-౿]')
kannada_unicode = re.compile(r'[ఀ-೿]')

# Test strings
telugu_text = "ఈ రహదారి మార్చు సమస్య ఉంది"
kannada_text = "ಈ ರಸ್ತೆಯಲ್ಲಿ ಸಮಸ್ಯೆ ಇದೆ"

print(f"Telugu test: '{telugu_text}'")
print(f"  Has Telugu: {bool(telugu_unicode.search(telugu_text))}")
print(f"  Has Kannada: {bool(kannada_unicode.search(telugu_text))}")

print(f"\nKannada test: '{kannada_text}'")
print(f"  Has Telugu: {bool(telugu_unicode.search(kannada_text))}")
print(f"  Has Kannada: {bool(kannada_unicode.search(kannada_text))}")