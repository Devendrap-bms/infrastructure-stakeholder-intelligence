---
name: mldemo-status
description: ML service connectivity and multilingual classification status for Phase A demo
metadata:
  type: project
---

# ML Service Demo Status

## Connectivity Architecture
- ML Service: `http://127.0.0.1:8082` (FastAPI keyword-based classification on localhost)
- Convex: Cloud deployment `standing-camel-294.convex.cloud`
- **Limitation**: Convex cloud cannot reach localhost
- **Workaround**: Run Convex dev locally (`bunx convex dev`) to execute actions locally

## Multilingual Classification Results
| Language | Status | Confidence | Notes |
|----------|--------|------------|-------|
| English (en) | WORKING | 0.61-0.80 | All 5 categories verified |
| Telugu (te) | WORKING | 0.70 | Native script keyword matching |
| Kannada (kn) | WORKING | 0.68 | Native script keyword matching |
| Romanized Telugu (te-Latn) | WORKING | 0.70-0.80 | Latin script transliteration |
| Romanized Kannada (kn-Latn) | WORKING | 0.63-0.80 | Latin script transliteration |

## Fixes Applied
- Added compound keywords for native script classification
- Fixed case-insensitive keyword matching (lower() comparison)
- Added Romanized Kannada language detection patterns

## Test Counts
- Python tests (model_service.py): 39 pass
- Python tests (extract_worker.py): 72 pass
- Convex tests: 972 pass
- Build: Successful

## Required User Actions
1. Set ML_SERVICE_URL in Convex environment for live demo:
```bash
bunx convex env set ML_SERVICE_URL "http://127.0.0.1:8082"
bunx convex dev  # Local development mode for demo
```

2. Document worker requires credentials:
- BETTER_AUTH_WORKER_EMAIL
- BETTER_AUTH_WORKER_PASSWORD
- CONVEX_PROJECT_ID

## Document Worker Status
Credentials not configured. Worker cannot poll/process documents without:
- Better Auth account with project access
- Production-ready for when credentials are provisioned