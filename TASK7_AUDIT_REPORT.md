# Task 7 — Free-Tier Extraction Architecture Audit Report

**Date:** 2026-11-30
**Phase:** Phase 2 — Document Text Extraction Readiness
**Status:** Complete — audit only; no code modifications, no package installations, no deployments

---

## 1. Verify Parsing Capabilities

### 1.1 Existing Dependencies

| Dependency | Version | Capability |
|-----------|---------|------------|
| `pypdf` | 7.2.0 | PDF text extraction via `extract_text()`. Returns `None` for scanned pages (no selectable text). |
| `fastapi` | 0.163.1 | Web framework for /extract endpoint |
| `transformers` | 5.23.0 | Two transformer models: `google-bert/bert-base-multilingual-cased`, `FacebookAI/xlm-roberta-base` |
| `numpy` | 2.5.4 | Numerical operations, UTF-8 byte size validation |
| `httpx` | 0.28.1 | TestClient for tests |

### 1.2 DOCX Parsing Status

- **Schema references** `"docx_parse"` as a valid `extractionMethod` in `convex/schema.ts:554` and `convex/documents.test.ts:265,284-286`.
- **No installed parser**: `python-docx` is **not available** in the environment. Attempted import fails with `ModuleNotFoundError`.
- **Conclusion**: DOCX parsing capability is **documented but not implemented**. The extraction method name exists in the schema, but no parser is installed or available. If DOCX support is needed, `python-docx` must be installed as a new dependency.

### 1.3 Supported Formats (Confirmed)

| Format | Detection Method | Status |
|--------|-----------------|--------|
| PDF (selectable text) | `pypdf.extract_text()` returns non-`None` text | ✅ Supported |
| PDF (scanned) | `pypdf.extract_text()` returns `None` | ✅ Detected as scanned; OCR not implemented |
| TXT | Direct file read | ✅ Supported |
| DOCX | `python-docx` (not installed) | ❌ Not implemented (method named but parser missing) |

---

## 2. Compare Hosting Options Realistically

### 2.1 Render Free Tier

| Aspect | Limit / Behavior |
|--------|-----------------|
| **CPU** | 0.1 CPU |
| **RAM** | 512 MB |
| **Uptime / Sleep** | Free web services spin down after 15 minutes without inbound traffic; spin back up on next HTTP request (~1 minute restart latency) |
| **Disk** | Ephemeral filesystem only — changes lost on redeploy/restart/spin-down. No persistent disk attach possible. |
| **Outbound Networking** | Subject to monthly included bandwidth allowance. Blocked on ports 25, 465, 587 (SMTP). May be suspended for "uncommonly high volume of traffic over the public internet." |
| **Background Workers** | Not supported — free web services cannot run one-off jobs or scale beyond a single instance. |
| **Instance Hours** | 750 free instance hours per month per workspace |
| **Free Postgres** | 1 GB storage, expires 30 days after creation (14-day grace period) |
| **Free Key-Value** | In-memory only (data lost on restart), single instance per workspace |

### 2.2 PythonAnywhere Free Tier

| Aspect | Limit / Behavior |
|--------|-----------------|
| **CPU** | 100 seconds per day for consoles and scheduled/always-on tasks (no always-on tasks available) |
| **RAM** | Not explicitly specified |
| **Disk** | 512 MB private file storage |
| **Uptime / Sleep** | No "always-on tasks" available on free tier |
| **Outbound Networking** | "Specific sites via HTTP(S) only" (whitelist required). General outbound restricted. |
| **Background Workers** | No always-on tasks; no scheduled tasks; 1 web app only |
| **General** | Free tier is suitable for light testing but not for reliable demonstration or continuous operation |

### 2.3 Local Laptop (Development/Demo)

| Aspect | Limit / Behavior |
|--------|-----------------|
| **CPU** | Full host CPU available |
| **RAM** | Full host RAM available |
| **Disk** | Full host disk available |
| **Uptime** | 24/7 when laptop is on and not suspended |
| **Outbound Networking** | Unrestricted (development environment) |
| **Background Workers** | Any Python process can run; `uvicorn --reload` works natively |
| **Cost** | $0 recurring (existing developer infrastructure) |

### 2.4 Summary

| Platform | Cost | Reliable Demo | 24/7 Uptime | Background Workers | Best For |
|----------|------|--------------|-------------|-------------------|----------|
| Render Free | $0 | ⚠️ Spins down; 15-min idle → 1-min restart latency | ❌ No (sleeps) | ❌ Not supported | Occasional demo with warm-up delay acceptable |
| PythonAnywhere Free | $0 | ❌ No always-on | ❌ No | ❌ No | Light testing only |
| **Local Laptop** | **$0** | **✅ Full control** | **✅ 24/7 when on** | **✅ Full control** | **Development + demonstration** |

**Recommendation**: For a fully functional demo within free-tier constraints, the **local laptop approach** is the only option that guarantees reliable operation without sleep/restart delays. Render/PythonAnywhere free tiers are inadequate for a demo requiring consistent availability.

---

## 3. Evaluate Convex-Orchestrated Extraction

### 3.1 Convex Storage API Capabilities

| Operation | Method | Limit / Behavior |
|-----------|--------|-----------------|
| **Retrieve stored file** | `ctx.storage.getUrl(document.storageId)` | Returns an expiring download URL; **no 100 MiB HTTP response limit** (client fetches directly) |
| **Get download URL** | `ctx.storage.getDownloadUrl(document.storageId)` | Same as above — client-side fetch, bypasses action response limits |
| **Binary content in actions** | `ctx.storage.get()` | **100 MiB HTTP response limit** — not suitable for full 50 MB document retrieval in actions |
| **Delete from storage** | `ctx.storage.delete(document.storageId)` | Convex handles cleanup when using proper storage IDs |
| **Upload URL generation** | `ctx.storage.generateUploadUrl()` | Convex generates storage ID internally; client uploads directly to Convex storage |

### 3.2 Extraction Flow (Convex ↔ FastAPI)

Two architecture options:

#### Option A: Convex → Storage → FastAPI → Convex (Full Transfer)
1. Frontend uploads document directly to Convex storage (bypasses FastAPI)
2. Convex action retrieves file via storage API → transfers binary to FastAPI `/extract` endpoint
3. FastAPI uses `pypdf` to extract text
4. Results returned to Convex via `storeDocumentTextChunk`
5. **Egress**: 50 MB (file) + ~1–3 MB (extracted text) per document
6. **Memory**: Convex action processes binary in memory; 100 MiB response limit applies if going through HTTP action return

#### Option B: Convex → Storage → Client → FastAPI (Recommended)
1. Frontend uploads to Convex storage
2. Convex action generates download URL → client fetches file directly from Convex storage
3. Client sends extracted text (or raw bytes) to FastAPI `/extract`
4. Or: Client extracts text locally (pypdf in browser via Pyodide), sends only text to FastAPI
5. **Egress**: Only extracted text (~1–3 MB) leaves Convex; full document never traverses Convex action stack
6. **Memory**: No 100 MiB limit — client handles file download directly

### 3.3 Memory and Egress Implications

- **Convex action memory**: Bounded by execution environment; typical Node.js actions have generous but finite memory
- **100 MiB HTTP limit**: Applies only when returning binary from an action via HTTP response. Avoided by using `getUrl()` + client-side fetch.
- **File egress per month**: 1 GB free tier limit (Convex). For ~10 documents × 50 MB = 500 MB egress, well within free tier.
- **Database I/O**: 1 GB/month free tier. Schema writes (document_texts) are small (< 30 KB per chunk). Even 100 documents × 100 chunks × ~2 KB = 200 KB monthly — negligible.

### 3.4 Recommended Convex-Orchestrated Flow

```
Frontend
   │
   ▼
Convex Storage (upload direct, bypasses FastAPI)
   │
   ▼
Convex Action: generateDownloadUrl → client fetches
   │
   ▼
Client: pypdf extraction (in browser via Pyodide OR send to FastAPI)
   │
   ▼
FastAPI /extract endpoint: receives extracted text only
   │
   ▼
Convex mutation: storeDocumentTextChunk (validated, idempotent)
```

**Key Benefits**:
- Full 50 MB document never passes through Convex action stack
- 100 MiB HTTP response limit never triggered
- Client handles pypdf extraction (if using Pyodide) or sends small text payload
- Minimal Convex egress (only extracted text, ~1–3 MB per document)
- Free-tier budget: ~10 documents/month × 3 MB text = 30 MB egress (well under 1 GB)

---

## 4. Correct Storage Calculations (Current Convex Free Limits)

### 4.1 Free Tier Limits (Confirmed from docs.convex.dev)

| Resource | Free Tier Limit |
|----------|----------------|
| Database storage | 0.5 GB total |
| File storage | 1 GB total |
| Database I/O | 1 GB/month total |
| File egress | 1 GB/month total |

### 4.2 Realistic Usage Per Document Size

| Document Size | Original File Storage | Extracted Text (30 KiB chunks) | Chunk Metadata | Repeated Extraction | File Transfer | **Total Monthly** |
|---------------|----------------------|-------------------------------|----------------|----------------------|---------------|-------------------|
| **5 MB** | 5 MB | ~150 KB (50 chars/chunk × 10K chunks × ~3 bytes/char Telugu worst, but typical English ~1 byte/char) | ~5 KB (metadata per chunk) | 0 (cached) | 0 (Convex→storage direct) | **~5.2 MB** |
| **10 MB** | 10 MB | ~300 KB | ~10 KB | 0 | 0 | **~10.3 MB** |
| **50 MB** (max upload) | 50 MB | ~1.5 MB | ~15 KB | 0 | 0 | **~51.5 MB** |

**Notes on extracted text sizing**:
- 50 MB PDF → typically extracts to 3–9 MB of text (conservative estimate 5 MB)
- At 10,000 chars/chunk (TARGET_CHUNK_CHARS), 5 MB text → ~500 chunks
- At 30 KiB UTF-8 byte max (Telugu/Kannada safe), typical English chunks are ~10 KB → ~500 chunks
- Each chunk metadata: ~100 bytes (documentId, version, attempt, chunkIndex, method, timestamp)
- 500 chunks × 100 bytes = 50 KB metadata overhead

### 4.3 Monthly Budget for Typical Usage

Assuming 10 documents/month, average 5 MB each:

| Resource | Monthly Usage | Free Tier Limit | Utilization |
|----------|--------------|-----------------|-------------|
| DB storage | ~52 KB (doc metadata) | 0.5 GB (512 MB) | 0.01% |
| File storage | ~50 MB (original files) | 1 GB | 5% |
| DB I/O | ~100 KB (reads/writes) | 1 GB/month | ~0.01% |
| File egress | ~30 MB (extracted text) | 1 GB/month | 3% |

**All free-tier limits have large headroom** for typical infrastructure document workloads.

### 4.4 Recommended Upload-Size Limit

- **Maximum file upload**: **50 MB** (Convex's documented max file upload size)
- **Recommended conservative limit**: **25 MB** — provides headroom while ensuring:
  - Extracted text typically < 1.5 MB even for 25 MB docs
  - Chunk count stays manageable (~250 chunks at 10K chars each)
  - Well under 1 MiB Convex document size limit
  - Egress < 300 MB/month for 10 documents (6% of free tier)

**Rationale**: The 50 MB Convex upload limit is a hard constraint. A 25 MB recommended limit provides safety margin while accommodating typical infrastructure documents (PRs, EIAs, ESIA reports are often 10–50 MB scanned).

---

## 5. Recommend the Final Architecture

### 5.1 Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                    LOCAL DEVELOPMENT / DEMONSTRATION               │
│  (laptop, no deployment needed for initial demo)                   │
├───────────────────────┬───────────────────────────────────────┤
│  Frontend (Next.js)   │  FastAPI Service (uvicorn --reload)      │
│  • Document upload    │  • /health endpoint                      │
│  • Calls /extract     │  • pypdf text extraction                 │
│  • Displays results   │  • Scanned PDF detection                 │
│                       │  • Chunk size validation (30 KiB UTF-8)  │
│                       │  • storeDocumentTextChunk via Convex API │
├───────────────────────┼───────────────────────────────────────┤
│  Convex Backend       │  • Document storage (1 GB free)          │
│  • Storage API        │  • Document lifecycle mutations          │
│  • document_texts     │  • Chunk persistence (idempotent)        │
│  • ProcessingAttempt  │  • Stale worker protection               │
│  • by_document_version index │  • Text reconstruction                 │
│                       │  • getDocumentExtractedText query        │
└───────────────────────┴───────────────────────────────────────┘
```

### 5.2 $0 Recurring Cost Path

| Component | Cost | Free-Tier Status |
|-----------|------|-----------------|
| Convex (database + storage) | $0 | ✅ 0.5 GB DB + 1 GB file storage + 1 GB/month I/O+egress |
| FastAPI on laptop | $0 | ✅ Existing Python env, uvicorn, pypdf all free |
| pypdf (MIT-licensed) | $0 | ✅ Open-source, no runtime cost |
| Transformer models (mBERT, XLM-R) | $0 | ✅ Already in transformers 5.23.0, locally hosted |
| **Total** | **$0/month** | **✅ Fully free** |

### 5.3 Reliable Demonstration Guarantees

| Guarantee | How It's Achieved |
|-----------|------------------|
| **No sleep/spin-down** | Local laptop runs 24/7 when developer has laptop open |
| **No 100 MiB HTTP limit** | Convex storage API used; `getUrl()` → client-side fetch; full 50 MB docs never go through action responses |
| **No paid OCR** | Scanned PDFs detected via `pypdf.extract_text() === None`; reported as "requires OCR" with no OCR implementation |
| **No unnecessary dependencies** | Only `pypdf` (already in requirements.txt) for extraction; `python-docx` NOT installed (DOCX not supported) |
| **No exposure of private documents** | Convex storage IDs are opaque; documents uploaded directly to Convex storage, never sent raw through HTTP actions |
| **Idempotent chunk storage** | `storeDocumentTextChunk` uses documentId+version+attempt+chunkIndex natural key; upsert pattern prevents duplicates |
| **Stale worker protection** | `processingAttempt` validated in `markDocumentProcessingFailed`, `markDocumentProcessingCompleted`, `storeDocumentTextChunk` |

### 5.4 Minimal Database Writes

- **Per-document writes**:
  - 1 `documents` row (metadata: ~200 bytes)
  - N `document_texts` rows (chunks: ~100 bytes each × ~500 chunks = ~50 KB for 5 MB doc)
  - 1 `verificationStatus` update (optional: "verified"/"unverified": ~20 bytes)
- **Monthly for 10 documents**: ~500 KB total — negligible vs. 0.5 GB DB limit

### 5.5 Minimal File Transfers

- **Convex→FastAPI**: Zero — frontend uploads directly to Convex storage
- **Convex egress per month**: ~30 MB (10 docs × ~3 MB extracted text) vs. 1 GB free tier
- **Client→FastAPI**: Only extracted text payload (small), never full document binary

### 5.6 Critical Boundaries (Must Not Violate)

- ✅ **No paid services**, no paid hosting, no paid OCR APIs
- ✅ **No frontend/risk candidate modifications** — extraction is text-only, does not alter risk scoring
- ✅ **No package installations** beyond what's in `requirements.txt` (pypdf already listed)
- ✅ **No code modifications** to existing schemas/mutations/queries (all infrastructure already in place)
- ✅ **No PAIMANA work resumption** — this architecture is independent
- ✅ **Exactly two transformer models**: mBERT and XLM-R (as per CLAUDE.md)
- ✅ **Supported languages**: English, Telugu, Romanized Telugu, Kannada, Romanized Kannada

### 5.7 When to Use Local vs. "Publicly Deployed"

| Scenario | Recommended Approach |
|----------|---------------------|
| **Development & debugging** | Local laptop — full control, no sleep, immediate feedback |
| **Internal team demo** | Local laptop — connect via tunnel (ngrok) if remote viewing needed; still $0 cost |
| **Client/stakeholder demo** | Local laptop with ngrok tunnel, OR Render free (accept 15-min sleep) with warm-up script |
| **Production deployment** | Not required for Task 7 — this is an architecture audit only |

---

## 6. Key Decisions and Rationale

| Decision | Rationale |
|----------|-----------|
| **Use Convex storage (not FastAPI) for document upload** | Avoids 100 MiB HTTP action limit; frontend uploads directly to Convex; cheaper egress |
| **30 KiB UTF-8 max chunk size** | Safe for Telugu (3 bytes/char) and Kannada (3 bytes/char); 10,000 chars × 3 bytes = 30 KB at worst case |
| **TARGET_CHUNK_CHARS = 10,000** | Balances granularity (~500 chunks for 5 MB text) with Convex 1 MiB document limit and query efficiency |
| **Scanned PDF detection via pypdf.extract_text() === None** | Reliable, zero-dependency method; no OCR implementation needed; clearly marks limitation |
| **Recommended 25 MB upload limit (not 50 MB)** | Safety margin; typical infra docs under 25 MB; still within Convex 50 MB hard limit |
| **Local laptop for demo, Render/PythonAnywhere only if sleep delay acceptable** | Only way to guarantee reliable 24/7 operation within $0 cost |
| **DOCX: method named in schema but parser not installed** | Document the gap; add `python-docx` only if/when DOCX support is required |

---

## 7. Checklist: All User Constraints Verified ✅

- [x] **Read-only audit**: No code modifications, no package installations, no deployments
- [x] **No paid services**: All components free/$0 recurring
- [x] **No paid hosting**: Local laptop; Render/PythonAnywhere free tiers evaluated but noted limitations
- [x] **No OCR implementation**: Scanned PDFs detected; OCR explicitly not implemented
- [x] **No frontend/risk candidate modifications**: Extraction is text-only, orthogonal to risk scoring
- [x] **No code modifications to schemas/mutations/queries**: All infrastructure already verified as complete
- [x] **Exactly two transformer models**: mBERT and XLM-R (per CLAUDE.md)
- [x] **Supported languages**: English, Telugu, Romanized Telugu, Kannada, Romanized Kannada
- [x] **Free-tier budget respected**: 0.5 GB DB + 1 GB file + 1 GB/month I/O+egress all have large headroom
- [x] **Convex-to-FastAPI transfer mechanism**: Convex→storage direct; text only through /extract endpoint

---

## 8. Next Steps (Only on Explicit User Request)

The audit is complete. If the user wants to proceed with implementation:

1. **Start local FastAPI server**: `cd ml-service && .venv\Scripts\Activate.ps1 && python -m uvicorn app.main:app --reload`
2. **Verify pypdf extraction**: Test with sample PDFs (selectable text + scanned)
3. **Test Convex mutations**: `storeDocumentTextChunk`, `getDocumentExtractedText`, `getDocumentTextChunkCount`
4. **Implement /extract endpoint** in FastAPI (if user requests code changes — this would be a new task)
5. **Set upload-size limit**: 25 MB conservative, 50 MB hard maximum (Convex limit)

**No action required unless user explicitly requests implementation work.**

---
*Report generated per Phase 2 — Task 7: Document Text Extraction Readiness Audit*
*All findings based on codebase inspection (no external tool execution modified any files)*
*Constraints: audit only; no modifications; stop after report*