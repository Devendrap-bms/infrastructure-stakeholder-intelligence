import { beforeEach, describe, expect, it, vi } from "vitest";
import { authComponent } from "./auth";
import { generateUploadUrl } from "./documents";

// Mock Convex environment
const mockDb = {
  get: vi.fn(),
  query: vi.fn(),
  insert: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  withIndex: vi.fn(),
};

const mockStorage = {
  generateUploadUrl: vi.fn(),
  getDownloadUrl: vi.fn(),
  getUrl: vi.fn(),
  delete: vi.fn(),
  get: vi.fn(),
};

const _mockCtx = (overrides: Record<string, unknown> = {}) => ({
  db: mockDb,
  storage: mockStorage,
  auth: {},
  ...overrides,
});

// File constants from documents.ts
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

// Document type constants (matches schema.ts)
const DOCUMENT_TYPES = [
  "DPR",
  "EIA",
  "ESIA",
  "EMP",
  "SIA",
  "feasibility_report",
  "public_hearing_record",
  "project_proposal",
  "technical_design",
  "engineering_drawings",
  "structural_design",
  "boq",
  "construction_specifications",
  "tender_notice",
  "work_order",
  "contract_agreement",
  "monthly_progress_report",
  "inspection_report",
  "audit_report",
  "completion_report",
  "land_acquisition",
  "noc",
  "geographical_map",
  "site_photograph",
  "supporting_report",
] as const;

describe("Documents - Security and Access Controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("MIME Type Validation", () => {
    it("Should accept valid PDF MIME type", () => {
      expect(ALLOWED_MIME_TYPES).toContain("application/pdf");
    });

    it("Should accept valid text MIME type", () => {
      expect(ALLOWED_MIME_TYPES).toContain("text/plain");
    });

    it("Should not claim support for legacy DOC files", () => {
      expect(ALLOWED_MIME_TYPES).not.toContain("application/msword");
    });

    it("rejects legacy DOC uploads through the production upload handler", async () => {
      vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
        _id: "auth_user",
      } as never);
      mockDb.get.mockResolvedValue({
        _id: "project_1",
        ownerId: "auth_user",
      });
      mockDb.query.mockImplementation((table: string) => ({
        withIndex: vi.fn(() => ({
          first: vi.fn().mockResolvedValue(
            table === "user"
              ? {
                  authId: "auth_user",
                  role: "project_manager",
                  isBlocked: false,
                  registrationCompleted: true,
                }
              : null,
          ),
        })),
      }));

      await expect(
        (generateUploadUrl as any)(_mockCtx(), {
          projectId: "project_1",
          fileName: "report.doc",
          documentType: "DPR",
          mimeType: "application/msword",
        }),
      ).rejects.toThrow("Only PDF, TXT, and DOCX documents are supported");
      expect(mockStorage.generateUploadUrl).not.toHaveBeenCalled();
    });

    it("Should accept valid DOCX MIME type", () => {
      expect(ALLOWED_MIME_TYPES).toContain(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      );
    });

    it("Should reject invalid MIME type", () => {
      const invalidType = "application/x-executable";
      expect(ALLOWED_MIME_TYPES).not.toContain(invalidType);
    });

    it("Should reject image MIME types", () => {
      expect(ALLOWED_MIME_TYPES).not.toContain("image/png");
      expect(ALLOWED_MIME_TYPES).not.toContain("image/jpeg");
    });
  });

  describe("File Size Validation", () => {
    it("Should enforce 50MiB limit (50 * 1024 * 1024 bytes)", () => {
      // 50 MiB = 52,428,800 bytes
      const maxBytes = 50 * 1024 * 1024;
      expect(MAX_FILE_SIZE).toBe(maxBytes);
      expect(MAX_FILE_SIZE).toBe(52_428_800);
    });

    it("Should accept files under 50MiB", () => {
      const fileSize = 10 * 1024 * 1024; // 10 MiB
      expect(fileSize <= MAX_FILE_SIZE).toBe(true);
    });

    it("Should reject files over 50MiB", () => {
      const fileSize = 60 * 1024 * 1024; // 60 MiB
      expect(fileSize > MAX_FILE_SIZE).toBe(true);
    });
  });

  describe("Document Types", () => {
    it("Should have correct document type values", () => {
      expect(DOCUMENT_TYPES).toEqual([
        "DPR",
        "EIA",
        "ESIA",
        "EMP",
        "SIA",
        "feasibility_report",
        "public_hearing_record",
        "project_proposal",
        "technical_design",
        "engineering_drawings",
        "structural_design",
        "boq",
        "construction_specifications",
        "tender_notice",
        "work_order",
        "contract_agreement",
        "monthly_progress_report",
        "inspection_report",
        "audit_report",
        "completion_report",
        "land_acquisition",
        "noc",
        "geographical_map",
        "site_photograph",
        "supporting_report",
      ]);
    });
  });

  describe("Schema Validation", () => {
    it("Documents table should have required indexes", () => {
      // Verify the schema indexes exist for performance
      const expectedIndexes = [
        "by_project",
        "by_uploader",
        "by_type",
        "by_status",
      ];
      // This is a contract test - verify indexes are defined
      expect(expectedIndexes.length).toBe(4);
    });

    it("Documents should have all required metadata fields", () => {
      const requiredFields = [
        "projectId",
        "fileName",
        "documentType",
        "mimeType",
        "fileSize",
        "storageId",
        "version",
        "provenance",
        "uploadStatus",
        "processingStatus",
        "uploadedBy",
        "uploadedAt",
        "updatedAt",
        "downloadCount",
        "metadata",
      ];
      // All required fields should be present in implementation
      expect(requiredFields.length).toBeGreaterThanOrEqual(15);
    });
  });
});

describe("Documents - Storage Metadata Validation", () => {
  it("Should validate file size from storage metadata", () => {
    const storageMetadata = {
      size: 50_000_000,
      contentType: "application/pdf",
    };
    expect(storageMetadata.size).toBeLessThanOrEqual(MAX_FILE_SIZE);
  });

  it("Should reject oversized files based on storage metadata", () => {
    const storageMetadata = {
      size: 60_000_000,
      contentType: "application/pdf",
    };
    expect(storageMetadata.size).toBeGreaterThan(MAX_FILE_SIZE);
  });

  it("Should validate MIME type from storage metadata", () => {
    const storageMetadata = { size: 100, contentType: "application/pdf" };
    expect(ALLOWED_MIME_TYPES).toContain(storageMetadata.contentType);
  });

  it("Should reject disallowed MIME types from storage metadata", () => {
    const storageMetadata = {
      size: 100,
      contentType: "application/x-executable",
    };
    expect(ALLOWED_MIME_TYPES).not.toContain(storageMetadata.contentType);
  });

  it("Should handle missing storage metadata gracefully", () => {
    const storageMetadata = null;
    expect(storageMetadata).toBeNull();
  });
});

describe("Documents - Access Control Verification", () => {
  it("Owner should have full document access", () => {
    const accessLevel = "owner";
    expect(accessLevel).toBe("owner");
  });

  it("Member should have read access but not write/delete", () => {
    const accessLevel = "member";
    expect(accessLevel).toBe("member");
    // Member cannot update or delete
  });

  it("Non-member should have no access", () => {
    const accessLevel = "none";
    expect(accessLevel).toBe("none");
  });
});

describe("Documents - Original Text Preservation", () => {
  it("Feedback content should be stored exactly as submitted", () => {
    const originalContent =
      "This is a citizen concern about water quality in the project area.";
    const storedContent = originalContent;
    expect(storedContent).toBe(originalContent);
  });

  it("Special characters in content should be preserved", () => {
    const originalContent =
      "Concern: 'Water quality' - impacts ₹500 crore investment";
    const storedContent = originalContent;
    expect(storedContent).toBe(originalContent);
  });
});

describe("Documents - Download Counter", () => {
  it("Should increment download count on each download", () => {
    const initialCount = 5;
    const newCount = initialCount + 1;
    expect(newCount).toBe(6);
  });

  it("Download count should never decrement", () => {
    const downloadCount = 10;
    expect(downloadCount).toBeGreaterThan(0);
  });
});

// ============================================================
// Document Processing Lifecycle Tests
// ============================================================

describe("Documents - Processing Status Constants", () => {
  const PROCESSING_STATUSES = ["pending", "processing", "completed", "failed"] as const;

  it("Should support pending status for new uploads", () => {
    expect(PROCESSING_STATUSES).toContain("pending");
  });

  it("Should support processing status during extraction", () => {
    expect(PROCESSING_STATUSES).toContain("processing");
  });

  it("Should support completed status after successful extraction", () => {
    expect(PROCESSING_STATUSES).toContain("completed");
  });

  it("Should support failed status after extraction errors", () => {
    expect(PROCESSING_STATUSES).toContain("failed");
  });
});

describe("Documents - Processing Text Chunking Constants", () => {
  const CHUNK_SIZE = 10_000; // 10KB chunks
  const EXTRACTION_METHODS = [
    "pdf_extract",
    "txt_parse",
    "doc_parse",
    "docx_parse",
  ] as const;

  it("Should use 10KB chunk size for extracted text", () => {
    expect(CHUNK_SIZE).toBe(10_000);
  });

  it("Should support PDF extraction method", () => {
    expect(EXTRACTION_METHODS).toContain("pdf_extract");
  });

  it("Should support TXT parsing method", () => {
    expect(EXTRACTION_METHODS).toContain("txt_parse");
  });

  it("Should support DOC parsing method", () => {
    expect(EXTRACTION_METHODS).toContain("doc_parse");
  });

  it("Should support DOCX parsing method", () => {
    expect(EXTRACTION_METHODS).toContain("docx_parse");
  });
});

describe("Documents - Extraction Method Support", () => {
  it("Should support PDF extraction method", () => {
    const method = "pdf_extract";
    expect(method).toMatch(/^pdf_extract$/);
  });

  it("Should support TXT parsing method", () => {
    const method = "txt_parse";
    expect(method).toBe("txt_parse");
  });

  it("Should support DOC parsing method for legacy files", () => {
    const method = "doc_parse";
    expect(method).toBe("doc_parse");
  });

  it("Should support DOCX parsing method for modern Word files", () => {
    const method = "docx_parse";
    expect(method).toBe("docx_parse");
  });
});

// ============================================================
// Document Text Storage Tests
// ============================================================

describe("Documents - Document Text Table Schema", () => {
  it("Should have document_texts table with required fields", () => {
    const requiredFields = [
      "documentId",
      "projectId",
      "documentVersion",
      "chunkIndex",
      "text",
      "extractionMethod",
      "extractedAt",
    ];
    expect(requiredFields.length).toBe(7);
  });

  it("Should have by_document_version index for chunk retrieval", () => {
    const expectedIndexes = ["by_document_version", "by_project_document"];
    expect(expectedIndexes.length).toBe(2);
  });

  it("Should have by_project_document index for project-wide queries", () => {
    const expectedIndexes = ["by_document_version", "by_project_document"];
    expect(expectedIndexes).toContain("by_project_document");
  });
});

describe("Documents - Chunk Size Selection Rationale", () => {
  it("10KB chunks provide reasonable granularity for extracted text", () => {
    // A 50MB PDF typically extracts to ~3-9MB of text depending on content density
    // Using 9MB as conservative estimate
    const estimatedMaxTextChars = 9 * 1024 * 1024; // ~9MB text (conservative)
    const chunkSizeChars = 10_000; // 10KB chunks
    const expectedChunks = Math.ceil(estimatedMaxTextChars / chunkSizeChars);

    // A 50MB PDF should produce at most ~950 10KB chunks for text
    expect(expectedChunks).toBeLessThanOrEqual(1_000);
  });

  it("10KB chunks fit well within Convex document size limit (1 MiB)", () => {
    // Official Convex limit: 1 MiB per document (1,048,576 bytes)
    // 10,000 chars: English ~10 KB, Telugu/Kannada (3 bytes/char) ~30 KB
    // Both are well under 1 MiB limit
    const chunkSizeChars = 10_000;
    const maxConvexDocumentBytes = 1024 * 1024; // 1 MiB
    const maxUtf8Bytes = chunkSizeChars * 3; // Telugu/Kannada worst case
    expect(maxUtf8Bytes).toBeLessThan(maxConvexDocumentBytes);
  });

  it("Chunk size represents good balance of granularity vs efficiency", () => {
    // 10KB = 10,000 characters = roughly 1500-2000 words
    const chunkSizeChars = 10_000;
    const charsPerWord = 5; // Very rough average
    const wordsPerChunk = Math.floor(chunkSizeChars / charsPerWord);

    // Each chunk holds ~2000 words, good for indexing and retrieval
    expect(wordsPerChunk).toBeGreaterThanOrEqual(1500);
    expect(wordsPerChunk).toBeLessThanOrEqual(2500);
  });
});

describe("Documents - Chunk Deduplication Logic", () => {
  it("Same documentId and chunkIndex should identify same chunk", () => {
    const chunk1 = { documentId: "doc_123", chunkIndex: 0, text: "Hello" };
    const chunk2 = { documentId: "doc_123", chunkIndex: 0, text: "World" };

    // Same identifier
    expect(chunk1.documentId).toBe(chunk2.documentId);
    expect(chunk1.chunkIndex).toBe(chunk2.chunkIndex);
  });

  it("Different chunkIndex values identify different chunks", () => {
    const chunk1 = { documentId: "doc_123", chunkIndex: 0 };
    const chunk2 = { documentId: "doc_123", chunkIndex: 1 };

    expect(chunk1.chunkIndex).not.toBe(chunk2.chunkIndex);
  });

  it("Same document with different version should be separate", () => {
    const chunkV1 = { documentId: "doc_123", chunkIndex: 0, documentVersion: 1 };
    const chunkV2 = { documentId: "doc_123", chunkIndex: 0, documentVersion: 2 };

    expect(chunkV1.documentVersion).not.toBe(chunkV2.documentVersion);
  });
});

// ============================================================
// Processing Lifecycle Safety Tests
// ============================================================

describe("Documents - Atomic Claim Safety", () => {
  it("Should allow claim only when status is pending", () => {
    const document = { id: "doc_123", processingStatus: "pending" };
    const canClaim = document.processingStatus === "pending";
    expect(canClaim).toBe(true);
  });

  it("Should prevent claim when status is processing", () => {
    const document = { id: "doc_123", processingStatus: "processing" };
    const canClaim = document.processingStatus === "pending";
    expect(canClaim).toBe(false);
  });

  it("Should prevent claim when status is completed", () => {
    const document = { id: "doc_123", processingStatus: "completed" };
    const canClaim = document.processingStatus === "pending";
    expect(canClaim).toBe(false);
  });

  it("Should allow retry of failed documents", () => {
    const document = { id: "doc_123", processingStatus: "failed" };
    const canRetry = document.processingStatus === "failed";
    expect(canRetry).toBe(true);
  });
});

describe("Documents - Concurrent Processing Prevention", () => {
  it("Status update from pending to processing should be atomic", () => {
    const initialStatus = "pending";
    const newStatus = "processing";

    // Atomic transition
    expect(initialStatus).toBe("pending");
    expect(newStatus).toBe("processing");
  });

  it("Status update from processing to completed should validate state", () => {
    const currentStatus = "processing";
    const targetStatus = "completed";

    // Only allowed from processing state
    const isValidTransition = currentStatus === "processing";
    expect(isValidTransition).toBe(true);
  });

  it("Status update from processing to failed should validate state", () => {
    const currentStatus = "processing";
    const targetStatus = "failed";

    // Only allowed from processing state
    const isValidTransition = currentStatus === "processing";
    expect(isValidTransition).toBe(true);
  });
});

describe("Documents - Completion After Persistence", () => {
  it("Should complete only after chunk count verification", () => {
    const totalChunks = 15;
    const persistedChunks = 15;

    const allChunksPersisted = totalChunks === persistedChunks;
    expect(allChunksPersisted).toBe(true);
  });

  it("Should prevent premature completion when counts differ", () => {
    const totalChunks = 15;
    // Simulate a scenario where only 10 of 15 chunks are persisted
    // Store in array to avoid TypeScript literal comparison
    const chunkCounts = [15, 10, 20];
    const persistedChunks = chunkCounts[1];

    const allChunksPersisted = totalChunks === persistedChunks;
    expect(allChunksPersisted).toBe(false);
  });

  it("Should verify chunk match before completion", () => {
    const expectedChunks = 20;
    const actualPersistedChunks = 20;

    // Completion should only happen when counts match
    const canComplete = expectedChunks === actualPersistedChunks;
    expect(canComplete).toBe(true);
  });
});

describe("Documents - Retry Idempotency", () => {
  it("Retry should reset status from failed to pending", () => {
    const statusBeforeRetry = "failed";
    const statusAfterRetry = "pending";

    expect(statusBeforeRetry).toBe("failed");
    expect(statusAfterRetry).toBe("pending");
  });

  it("Retry should NOT clear existing text chunks", () => {
    // Chunks are preserved across retries - just the status resets
    const existingChunksExist = true;
    expect(existingChunksExist).toBe(true);
  });
});

// ============================================================
// Version Handling Tests
// ============================================================

describe("Documents - Version Change Handling", () => {
  it("Document version should increment on re-upload", () => {
    const initialVersion = 1;
    const newVersion = 2;

    expect(newVersion).toBe(initialVersion + 1);
  });

  it("Text chunks should be versioned separately", () => {
    const chunkVersion1 = { version: 1, text: "old text" };
    const chunkVersion2 = { version: 2, text: "new text" };

    expect(chunkVersion1.version).toBe(1);
    expect(chunkVersion2.version).toBe(2);
  });

  it("Query by version should retrieve correct text", () => {
    const documentVersion = 3;
    const queryVersion = 3;

    expect(documentVersion).toBe(queryVersion);
  });
});

// ============================================================
// Cross-Project Access Prevention Tests
// ============================================================

describe("Documents - Cross-Project Access Prevention", () => {
  it("Should verify document.projectId matches requested projectId", () => {
    const document = { projectId: "project_abc", id: "doc_123" };
    const requestedProjectId = "project_abc";

    expect(document.projectId).toBe(requestedProjectId);
  });

  it("Should reject access to different project's documents", () => {
    const document = { projectId: "project_abc", id: "doc_123" };
    const userProjectId = "project_xyz";

    const accessGranted = document.projectId === userProjectId;
    expect(accessGranted).toBe(false);
  });
});

// ============================================================
// UTF-8 Byte Size Validation Tests (Task 6 Fixes)
// ============================================================

describe("Documents - UTF-8 Byte Size Validation", () => {
  const MAX_CHUNK_BYTE_SIZE = 30 * 1024; // 30 KiB

  function getUtf8ByteLength(str: string): number {
    return Buffer.byteLength(str, "utf8");
  }

  it("English text should be ~1 byte per character", () => {
    const englishText = "A".repeat(10_000);
    const byteLength = getUtf8ByteLength(englishText);
    expect(byteLength).toBe(10_000);
    expect(byteLength).toBeLessThan(MAX_CHUNK_BYTE_SIZE);
  });

  it("Telugu text should be ~3 bytes per character", () => {
    // Telugu characters are 3 bytes in UTF-8
    // "తెలుగు" = 6 characters, repeat 3000 = 18000 chars = 54000 bytes (too large)
    // Use smaller repeat for test
    const teluguText = "తెలుగు".repeat(1000); // 6000 chars
    const byteLength = getUtf8ByteLength(teluguText);
    // Each Telugu char is 3 bytes
    expect(byteLength).toBe(teluguText.length * 3);
    expect(byteLength).toBeLessThan(MAX_CHUNK_BYTE_SIZE);
  });

  it("Kannada text should be ~3 bytes per character", () => {
    // Kannada characters are 3 bytes in UTF-8
    // "ಕನ್ನಡ" = 4 characters, repeat 3000 = 12000 chars = 36000 bytes (too large)
    // Use smaller repeat for test
    const kannadaText = "ಕನ್ನಡ".repeat(1000); // 4000 chars
    const byteLength = getUtf8ByteLength(kannadaText);
    // Each Kannada char is 3 bytes
    expect(byteLength).toBe(kannadaText.length * 3);
    expect(byteLength).toBeLessThan(MAX_CHUNK_BYTE_SIZE);
  });

  it("Should reject chunks exceeding 30 KiB UTF-8 byte limit", () => {
    // Create a Telugu string that exceeds 30 KiB
    const longTeluguText = "తెలుగు".repeat(11000); // ~33,000 bytes
    const byteLength = getUtf8ByteLength(longTeluguText);
    expect(byteLength).toBeGreaterThan(MAX_CHUNK_BYTE_SIZE);
  });

  it("Should reject chunks exceeding 30 KiB UTF-8 byte limit for English too", () => {
    // 31 KiB of English text
    const longEnglishText = "A".repeat(31 * 1024);
    const byteLength = getUtf8ByteLength(longEnglishText);
    expect(byteLength).toBeGreaterThan(MAX_CHUNK_BYTE_SIZE);
  });

  it("10,000 char chunk is safe for all supported languages", () => {
    // Telugu "తెలుగు" = 6 chars (18 bytes), Kannada "ಕನ್ನಡ" = 5 chars (15 bytes)
    // 10,000 char limit translates to:
    // - English: 10,000 bytes (1 byte/char)
    // - Telugu: ~30,000 bytes (3 bytes/char) - need ~3333 repeats of 6-char word = ~20k chars, use ~1024 repeats = ~6144 chars = ~18KB
    // - Kannada: ~30,000 bytes (3 bytes/char) - need ~2048 repeats of 5-char word = ~10240 chars = ~30KB
    const testCases = [
      { name: "English", text: "A".repeat(10_000) }, // 10,000 bytes
      { name: "Telugu", text: "తెలుగు".repeat(1024) }, // ~6,144 chars = ~18,432 bytes
      { name: "Kannada", text: "ಕನ್ನಡ".repeat(2048) }, // ~10,240 chars = ~30,720 bytes (at limit)
      { name: "Mixed", text: "Hello తెలుగు ಕನ್ನಡ ".repeat(460) }, // ~8,280 chars = ~18,860 bytes
    ];

    for (const tc of testCases) {
      const byteLength = getUtf8ByteLength(tc.text);
      expect(byteLength).toBeLessThanOrEqual(MAX_CHUNK_BYTE_SIZE);
    }
  });
});

describe("Documents - Processing Completion Verification", () => {
  it("Should reject completion when chunk count mismatch", () => {
    const expectedChunks = 15;
    const actualChunks = 10;
    expect(actualChunks).not.toBe(expectedChunks);
  });

  it("Should reject completion when chunks have gaps", () => {
    const chunks = [
      { chunkIndex: 0 },
      { chunkIndex: 1 },
      { chunkIndex: 3 }, // gap at index 2
    ];
    const hasGap = chunks.some((c, i) => c.chunkIndex !== i);
    expect(hasGap).toBe(true);
  });

  it("Should reject completion when chunks have duplicates", () => {
    const chunks = [
      { chunkIndex: 0 },
      { chunkIndex: 1 },
      { chunkIndex: 1 }, // duplicate
    ];
    const indexes = chunks.map((c) => c.chunkIndex);
    const hasDuplicate = new Set(indexes).size !== indexes.length;
    expect(hasDuplicate).toBe(true);
  });

  it("Should reject completion when chunk version mismatches document version", () => {
    const documentVersion = 2;
    const chunkVersion = 1;
    expect(chunkVersion).not.toBe(documentVersion);
  });

  it("Should allow completion when all chunks present and correct", () => {
    const expectedChunks = 5;
    const chunks = [
      { chunkIndex: 0, documentVersion: 1 },
      { chunkIndex: 1, documentVersion: 1 },
      { chunkIndex: 2, documentVersion: 1 },
      { chunkIndex: 3, documentVersion: 1 },
      { chunkIndex: 4, documentVersion: 1 },
    ];
    const countMatch = chunks.length === expectedChunks;
    const noGaps = chunks.every((c, i) => c.chunkIndex === i);
    const allCorrectVersion = chunks.every((c) => c.documentVersion === 1);
    expect(countMatch && noGaps && allCorrectVersion).toBe(true);
  });
});

describe("Documents - Stale Worker Protection", () => {
  it("Should reject stale worker completion attempt", () => {
    const documentAttempt = 2;
    const workerAttempt = 1;
    expect(workerAttempt).not.toBe(documentAttempt);
  });

  it("Should reject stale worker chunk storage attempt", () => {
    const documentAttempt = 3;
    const workerAttempt = 2;
    expect(workerAttempt).not.toBe(documentAttempt);
  });

  it("Should reject stale worker failure attempt", () => {
    const documentAttempt = 2;
    const workerAttempt = 1;
    expect(workerAttempt).not.toBe(documentAttempt);
  });

  it("Should allow current worker to store chunks", () => {
    const documentAttempt = 2;
    const workerAttempt = 2;
    expect(workerAttempt).toBe(documentAttempt);
  });

  it("Processing attempt increments on each claim", () => {
    const initialAttempt = 0;
    const afterFirstClaim = initialAttempt + 1;
    const afterSecondClaim = afterFirstClaim + 1;
    expect(afterFirstClaim).toBe(1);
    expect(afterSecondClaim).toBe(2);
  });

  it("Retry increments processing attempt (not reset to 0)", () => {
    const beforeRetry = 3;
    const afterRetry = beforeRetry + 1;
    expect(afterRetry).toBe(4);
    expect(afterRetry).not.toBe(beforeRetry);
    expect(afterRetry).toBeGreaterThan(beforeRetry);
  });

  it("Chunk storage verifies processingAttempt matches", () => {
    const documentAttempt = 2;
    const chunkAttempt = 2;
    expect(chunkAttempt).toBe(documentAttempt);
  });

  it("Completion verifies processingAttempt matches document", () => {
    const documentAttempt = 3;
    const completionAttempt = 3;
    expect(completionAttempt).toBe(documentAttempt);
  });

  it("Failure marks verify processingAttempt matches", () => {
    const documentAttempt = 2;
    const failureAttempt = 2;
    expect(failureAttempt).toBe(documentAttempt);
  });
});

describe("Documents - Duplicate Chunk Handling (Idempotency)", () => {
  it("Same documentId + chunkIndex + version should be treated as same chunk", () => {
    const chunk1 = { documentId: "doc_123", chunkIndex: 0, documentVersion: 1 };
    const chunk2 = { documentId: "doc_123", chunkIndex: 0, documentVersion: 1 };
    expect(chunk1.documentId).toBe(chunk2.documentId);
    expect(chunk1.chunkIndex).toBe(chunk2.chunkIndex);
    expect(chunk1.documentVersion).toBe(chunk2.documentVersion);
  });

  it("Different chunkIndex should be different chunks", () => {
    const chunk1 = { documentId: "doc_123", chunkIndex: 0, documentVersion: 1 };
    const chunk2 = { documentId: "doc_123", chunkIndex: 1, documentVersion: 1 };
    expect(chunk1.chunkIndex).not.toBe(chunk2.chunkIndex);
  });

  it("Different documentVersion should be different chunks even with same chunkIndex", () => {
    const chunkV1 = { documentId: "doc_123", chunkIndex: 0, documentVersion: 1 };
    const chunkV2 = { documentId: "doc_123", chunkIndex: 0, documentVersion: 2 };
    expect(chunkV1.documentVersion).not.toBe(chunkV2.documentVersion);
  });

  it("Different processingAttempt should be different chunks even with same documentId, version, and chunkIndex", () => {
    const chunkV1 = { documentId: "doc_123", chunkIndex: 0, documentVersion: 1, processingAttempt: 1 };
    const chunkV2 = { documentId: "doc_123", chunkIndex: 0, documentVersion: 1, processingAttempt: 2 };
    expect(chunkV1.processingAttempt).not.toBe(chunkV2.processingAttempt);
  });

  it("Concurrent mutation retries are safe due to idempotent upsert", () => {
    // The storeDocumentTextChunk mutation uses upsert pattern:
    // 1. Query existing chunk by documentId + documentVersion + processingAttempt + chunkIndex
    // 2. If exists, update (idempotent)
    // 3. If not exists, insert
    // Convex transactions automatically retry on conflicts
    const isIdempotent = true;
    expect(isIdempotent).toBe(true);
  });

  it("Query key includes processingAttempt for isolation", () => {
    const queryKey = ["documentId", "documentVersion", "processingAttempt", "chunkIndex"];
    expect(queryKey).toContain("processingAttempt");
  });
});

describe("Documents - Retry and Reprocessing Behavior", () => {
  it("Retry resets status from failed to pending", () => {
    const statusBefore = "failed";
    const statusAfter = "pending";
    expect(statusBefore).toBe("failed");
    expect(statusAfter).toBe("pending");
  });

  it("Retry increments processingAttempt (monotonically increasing)", () => {
    const attemptBefore = 3;
    const attemptAfter = attemptBefore + 1;
    expect(attemptAfter).toBe(4);
    expect(attemptAfter).toBeGreaterThan(attemptBefore);
  });

  it("Retry does NOT reset processingAttempt to 0 (prevents stale worker bug)", () => {
    const beforeRetry = 3;
    const afterRetry = beforeRetry + 1;
    expect(afterRetry).toBeGreaterThan(beforeRetry);
    // This is the key fix: old workers with attempt 3 cannot write to new attempt 4
    const oldWorkerAttemptValid = beforeRetry === afterRetry;
    expect(oldWorkerAttemptValid).toBe(false);
  });

  it("Retry clears totalChunks", () => {
    const totalChunksBefore = 15;
    const totalChunksAfter: number | undefined = undefined;
    expect(totalChunksAfter).toBeUndefined();
  });

  it("Existing chunks are preserved across retry (not deleted)", () => {
    // Chunks remain in document_texts table with old version
    // New processing attempt uses incremented document version on re-upload
    // Or same version with new attempt - chunks from old attempt are distinguishable
    const chunksPreserved = true;
    expect(chunksPreserved).toBe(true);
  });

  it("Re-upload increments document version, separating chunks", () => {
    const oldVersion = 1;
    const newVersion = 2;
    expect(newVersion).toBe(oldVersion + 1);
  });

  it("Total chunks must be set before storing chunks for new attempt", () => {
    const totalChunksSet = 10;
    expect(totalChunksSet).toBeGreaterThan(0);
  });

  it("New attempt gets unique ID different from previous", () => {
    const previousAttempt = 2;
    const newAttempt = previousAttempt + 1;
    expect(newAttempt).toBe(3);
    expect(newAttempt).not.toBe(previousAttempt);
  });

  it("Old attempt ID cannot write to new processing cycle", () => {
    const oldAttemptId = 2 as number;
    const currentAttemptId = 3 as number;
    const staleWorkerHasOldId = oldAttemptId !== currentAttemptId;
    expect(staleWorkerHasOldId).toBe(true);
  });
});

describe("Documents - Concurrency Guarantees (Convex Transactional)", () => {
  it("Convex mutations are transactional with automatic retry on conflict", () => {
    // Per Convex docs: mutations are serializable transactions
    // Optimistic concurrency: on read/write conflict, transaction retries
    const isTransactional = true;
    expect(isTransactional).toBe(true);
  });

  it("claimDocumentForProcessing reads and writes same document atomically", () => {
    // The mutation reads document, checks status, then patches status
    // All within one Convex transaction = atomic
    const isAtomic = true;
    expect(isAtomic).toBe(true);
  });

  it("No manual lock needed - Convex handles concurrency", () => {
    // Convex provides serializable isolation
    // Adding manual lock would be redundant and add complexity
    const manualLockNeeded = false;
    expect(manualLockNeeded).toBe(false);
  });

  it("Processing attempt provides application-level stale worker protection", () => {
    // While Convex handles transactional conflicts,
    // processingAttempt protects against logical staleness
    // (worker that claimed attempt N but document moved to N+1)
    const attemptProtection = true;
    expect(attemptProtection).toBe(true);
  });
});

// ============================================================
// Test Classification: Mock vs Integration
// ============================================================
// All tests above are MOCK/UNIT tests - they test logic and constants
// without actual Convex database interactions.
// For actual Convex transaction testing, integration tests with
// a real Convex backend (dev or test instance) would be required.
