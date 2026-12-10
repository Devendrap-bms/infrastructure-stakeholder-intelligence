#!/usr/bin/env python3
import sys
sys.path.insert(0, '.')
import importlib
import app.model_service as ms
importlib.reload(ms)

# Test entity extraction for all 5 languages
tests = [
    ('en', 'Road construction on NH-47 is causing flooding due to drainage issues near Bengaluru'),
    ('te', 'రోడ్డు నిర్మాణం తూక్కు వలయంలో పాలిచింది మరియు బాగితం సమస్యలు'),
    ('kn', 'ರಸ್ತೆಯ ನಿರ್ಮಾಣ ತೂಕ್ಕು ಪ್ರದೇಶದಲ್ಲಿ ಸಮಸ್ಯೆಗಳು ಉಂಟು'),
    ('te-Latn', 'raaste construction tettku problems'),
    ('kn-Latn', 'raste nirmaan tettku problems'),
]

print('=== Entity Extraction Results ===')
for lang, text in tests:
    entities = ms.extract_entities(text, lang)
    print(f'{lang}: infra_types={entities.infrastructureTypes[:3]}, locations={entities.locations[:2]}')