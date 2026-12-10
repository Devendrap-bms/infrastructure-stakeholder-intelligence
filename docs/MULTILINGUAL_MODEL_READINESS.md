# Multilingual Model Readiness

**Current result:** Keyword/pattern fallback only. No trained mBERT or XLM-R checkpoint is loaded.

## Supported variants

- English
- Telugu native
- Telugu Romanized
- Kannada native
- Kannada Romanized

## Implemented behavior

- Native scripts use Unicode-range detection.
- Romanized scripts use explicit heuristic markers and are not calibrated.
- Classification uses the existing keyword classifier and reports `method: "keyword"` plus `isModelReady: false`.
- Entity extraction uses pattern-based extraction, not trained NER.
- Original feedback text is preserved exactly.
- Declared language and detected language/script are stored separately.

## Local HTTP evidence

- Health: degraded, `models_loaded: false`.
- `/classify` unauthenticated: HTTP 401.
- `/extract` unauthenticated: HTTP 401.
- Authenticated detection/classification/extraction: valid local responses.
- Representative Romanized Telugu: detected `te-Latn`.
- Representative Romanized Kannada: detected `kn-Latn`.
- 67 model/endpoint Python tests passed.

## Dataset readiness

Naamapadam, Dakshina, Bhasha-Abhijnaanam, WikiAnn, and a BBMP snapshot have been researched/inspected as documented in `DATASET_REGISTRY.md`. Suitable licensed, infrastructure-labelled Telugu/Kannada evaluation/training data is not established. Do not interpret heuristic keyword matches or synthetic fixtures as model accuracy.
