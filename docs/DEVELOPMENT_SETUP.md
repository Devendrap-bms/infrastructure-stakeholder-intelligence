# Development Environment Setup Guide

**Project:** Knowledge-Driven Stakeholder Analysis and Risk Intelligence for Infrastructure Planning
**Last Updated:** 2026-12-09

---

## 1. Prerequisites

### Tools Required
| Tool | Version | Install Command |
|------|---------|-----------------|
| Node.js | 24.x | `nvm install 24 && nvm use 24` |
| Bun | 1.4.0 | `npm install -g bun` |
| Python | 3.14.6 | Use python.org installer |
| Git | 2.55.0+ | `winget install Git.Git` |
| CUDA-capable GPU | Optional | For ML model acceleration |

### Python Virtual Environment
```powershell
cd ml-service
.\.venv\Scripts\Activate.ps1
```

---

## 2. Starting the Development Environment

Open **three terminal tabs**:

### Terminal 1: Frontend (Next.js)
```bash
# From project root
bun install
bun dev
# Access: http://localhost:3000
```

### Terminal 2: Convex DevTools
```bash
bunx convex dev
# Convex URL: https://standing-camel-294.convex.cloud
# API runs on port 53172, HTTP on 53173
```

### Terminal 3: ML Service (FastAPI)
```bash
cd ml-service
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --port 8082 --reload
# Access: http://127.0.0.1:8082
```

---

## 3. Creating Test Accounts

### Step 1: Registration (via frontend)
1. Visit `http://localhost:3000/auth/signup`
2. Create 5 test accounts with these emails:

| Email | Password | Initial Role |
|-------|----------|--------------|
| `admin@test.dev` | `Test123!` | `admin` (set via admin API) |
| `dept-admin@test.dev` | `Test123!` | `department_admin` (set via admin API) |
| `project-mgr@test.dev` | `Test123!` | `project_manager` (set via admin API) |
| `analyst@test.dev` | `Test123!` | `analyst` (set via admin API) |
| `citizen@test.dev` | `Test123!` | `citizen` (default role) |

### Step 2: First Admin Account (Secure Provisioning)

**Option A: Via Convex Dashboard (Recommended)**
1. Go to [Convex Dashboard](https://dashboard.convex.cloud/dev/standing-camel-294)
2. Navigate to Data → `user` table
3. Find the user with your signup email (created via `/auth/signup`)
4. Edit the `role` field from `citizen` to `admin`
5. Save the change

**Option B: Via Convex CLI (Developer command)**
```bash
# First, find your authId (from Better Auth session or dashboard)
# Then assign admin role:
bunx convex run users.assignRole --args='{"userId": "<your-user-id>", "role": "admin"}'
```

### Step 3: Assign Roles to Other Accounts

After the first admin is provisioned, use the Convex dashboard or CLI:

```bash
# Assign department_admin role
bunx convex run users.assignRole --args='{"userId": "<dept-admin-auth-id>", "role": "department_admin"}'

# Assign project_manager role
bunx convex run users.assignRole --args='{"userId": "<project-mgr-auth-id>", "role": "project_manager"}'

# Assign analyst role
bunx convex run users.assignRole --args='{"userId": "<analyst-auth-id>", "role": "analyst"}'

# citizen role is default (no action needed for citizenship@test.dev)
```

### Step 4: Assign Department to department_admin

```bash
# Find an existing department ID from the departments table
bunx convex run departments.listDepartments
# Returns: [{ "_id": "departmentId1", "name": "...", ... }]

# Assign the admin to department
bunx convex run users.assignDepartmentToUser --args='{"userId": "<dept-admin-auth-id>", "departmentId": "<department-id>"}'
```

---

## 4. Test Data Seeding

### Seed Test Data (Idempotent)

```bash
# Run once to create test data - safe to run multiple times
bunx convex run seedTestData
```

This creates:
- 2 test departments (Water Supply, Roads & Highways)
- 1 test project ("Bangalore Water Pipeline Expansion")
- 2 template mitigations

### Programmatic Test Data Setup

For custom test scenarios:

```bash
# Create a department
bunx convex run departments.createDepartment --args='{
  "name": "Test Department",
  "description": "Department for testing",
  "code": "TEST"
}'

# Create a project
bunx convex run projects.createProject --args='{
  "name": "Test Project",
  "description": "Project for integration testing",
  "location": {"lat": 12.9716, "lng": 77.5946, "address": "Bangalore"},
  "startDate": 1736160000000,
  "expectedEndDate": 1767696000000
}'

# Assign project to department (requires dept_admin or project owner)
bunx convex run departments.assignProjectToDepartment --args='{
  "projectId": "<project-id>",
  "departmentId": "<department-id>"
}'
```

---

## 5. Actual Frontend API Contracts

**The frontend uses Convex React client, NOT REST API routes.**

### How the Frontend Calls Backend APIs

```typescript
// Example: List departments (public - no auth required)
const departments = useQuery(api.departments.listDepartments, {});

// Example: Get current user
const user = useQuery(api.auth.getUserWithRole, {});

// Example: Get department details (requires auth)
const dept = useQuery(api.departments.getDepartment, { departmentId: "deptId" });

// Example: Add department member (requires dept_admin)
await mutate(api.departments.addDepartmentMember, {
  departmentId: "deptId",
  userId: "userId",
  role: "admin",
});
```

### Key Convex Functions (From SHARED_CONTRACTS.md §7.2)

| Function | Type | Auth Required |
|----------|------|---------------|
| `departments.listDepartments` | query | No (public view) |
| `departments.getDepartment` | query | Yes |
| `departments.createDepartment` | mutation | Admin only |
| `departments.deleteDepartment` | mutation | Admin only |
| `departments.addDepartmentMember` | mutation | Dept admin (own dept) |
| `departments.removeDepartmentMember` | mutation | Dept admin (own dept) |
| `departments.listDepartmentProjects` | query | Dept admin (own dept) |
| `projects.listProjects` | query | Authenticated |
| `projects.getProject` | query | Member |
| `projects.createProject` | mutation | Authenticated |
| `projects.listPublishedProjects` | query | None (public) |

---

## 6. ML Service Verification

### Health Check
```bash
curl http://127.0.0.1:8082/health
```

**Expected Response:**
```json
{
  "status": "ok",
  "service": "ml-service",
  "models_loaded": false,
  "models": [],
  "device": "cuda:0" or "cpu"
}
```

**Note:** `models_loaded: false` is **correct** - it indicates trained models are not loaded (keyword fallback is active).

### Language Detection
```bash
curl -X POST http://127.0.0.1:8082/detect-language \
  -H "Content-Type: application/json" \
  -d '{"text": "Water pipeline needs maintenance"}'
```

**Response:**
```json
{
  "language": "en",
  "confidence": 0.95,
  "script": "Latin"
}
```

**Supported Languages:** `en`, `te`, `te-Latn`, `kn`, `kn-Latn`

### Classification
```bash
curl -X POST http://127.0.0.1:8082/classify \
  -H "Content-Type: application/json" \
  -d '{"texts": ["Water quality is poor in this area"], "languages": ["en"]}'
```

**Response:**
```json
{
  "results": [
    {
      "category": "environmental",
      "confidence": 0.85,
      "method": "keyword",
      "isModelReady": false
    }
  ]
}
```

**Categories:** `environmental`, `social`, `technical`, `financial`, `legal`, `unclassified`

### Entity Extraction
```bash
curl -X POST http://127.0.0.1:8082/extract \
  -H "Content-Type: application/json" \
  -d '{"texts": ["Road construction in Bangalore affects residents"], "languages": ["en"]}'
```

**Response:**
```json
{
  "results": [
    {
      "locations": ["Bangalore"],
      "stakeholders": ["residents"],
      "infrastructureTypes": ["road"],
      "dates": []
    }
  ]
}
```

**Language Limitations:**
- English: Full pattern-based extraction works
- Telugu native (te): Limited to keyword matching
- Kannada native (kn): Limited to keyword matching
- Romanized (te-Latn, kn-Latn): Limited to keyword matching

---

## 7. Running Tests

### Convex Tests
```bash
# Run all tests
bun test

# Run specific test file
bun test convex/departments.test.ts

# Run with coverage
bun test --coverage
```

### TypeScript Compilation
```bash
bunx tsc --noEmit
```

### Production Build
```bash
bun run build
```

---

## 8. Environment Variables

**.env.local** (create if not exists):
```env
NEXT_PUBLIC_CONVEX_URL=https://standing-camel-294.convex.cloud
NEXT_PUBLIC_CONVEX_SITE_URL=http://localhost:3000
NEXT_PUBLIC_ML_SERVICE_URL=http://127.0.0.1:8082
SITE_URL=http://localhost:3000
BETTER_AUTH_SECRET=your-secret-here
```

---

## 9. Deployment Configuration

| Component | URL | Notes |
|-----------|-----|-------|
| **Convex** | https://standing-camel-294.convex.cloud | US East, free tier |
| **Frontend** | http://localhost:3000 | Dev server |
| **ML Service** | http://127.0.0.1:8082 | Keyword fallback active |

---

## 10. Remaining Blockers

| Issue | Status | Owner |
|-------|--------|-------|
| Supervised ML training | BLOCKED | No labeled Telugu/Kannada infrastructure data |
| INT-01B Live verification | BLOCKED | ML_SERVICE_URL not configured in Convex functions |
| E2E/Load tests | PENDING | Requires more test infrastructure |
| Production deployment | PENDING | Free tier limits need verification |

---

## 11. Quick Reference

```bash
# Start all services
# Terminal 1: bun dev
# Terminal 2: bunx convex dev
# Terminal 3: cd ml-service && .\.venv\Scripts\Activate.ps1 && python -m uvicorn app.main:app --port 8082 --reload

# Create admin from signup user
bunx convex run users.assignRole --args='{"userId": "<authId>", "role": "admin"}'

# Seed test data
bunx convex run seedTestData

# Run tests
bun test

# Build for production
bun run build
```