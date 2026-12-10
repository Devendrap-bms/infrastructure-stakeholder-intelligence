#!/usr/bin/env python
# -*- coding: utf-8 -*-
from app.model_service import ENVIRONMENTAL_KEYWORDS_TE

text = "వాతావరణ సమస్య తూక్కు నీటి నాణ్యత సమస్యలు"
print('Text:', text)
print()
print('Matching keywords:')
for kw in ENVIRONMENTAL_KEYWORDS_TE:
    if kw in text:
        print(f'  MATCH: {kw}')