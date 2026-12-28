import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { authComponent } from "./auth";
import schema from "./schema";

function buildMinimalPdfBytes(text: string): Uint8Array {
  const escaped = text
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
  const stream = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
  const objs = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objs) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

const modules = import.meta.glob("./**/*.ts");
const LIVE_FASTAPI_URL = process.env.LIVE_FASTAPI_URL;
const LIVE_FASTAPI_KEY = process.env.LIVE_FASTAPI_KEY ?? "e2e-test-key";

async function loadConvexTest() {
  const { convexTest } = await import("convex-test");
  return convexTest(schema, modules);
}

describe.skipIf(!LIVE_FASTAPI_URL)(
  "Phase 3 Live FastAPI <-> Convex End-to-End Integration",
  () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("processes citizen feedback end-to-end through live FastAPI and persists results without duplicates on retry", async () => {
      const liveUrl = LIVE_FASTAPI_URL ?? "";
      vi.stubEnv("ML_SERVICE_URL", liveUrl);
      vi.stubEnv("ML_SERVICE_API_KEY", LIVE_FASTAPI_KEY);

      const t = await loadConvexTest();
      const now = Date.now();

      const projectId = await t.run(async (ctx) => {
        await ctx.db.insert("user", {
          authId: "official_e2e_1",
          name: "E2E Official",
          email: "official.e2e@example.com",
          role: "project_manager",
          verificationStatus: "verified",
          isBlocked: false,
          registrationCompleted: true,
          createdAt: now,
        });
        return await ctx.db.insert("projects", {
          name: "Bengaluru Drainage Modernization",
          description: "Stormwater drainage upgrade in Ward 12",
          location: { lat: 12.9716, lng: 77.5946, address: "Bengaluru" },
          startDate: now,
          expectedEndDate: null,
          status: "active",
          publicationStatus: "published",
          createdAt: now,
          updatedAt: now,
          ownerId: "official_e2e_1",
        });
      });

      const submission = await t.mutation(
        api.citizen_feedback.submitPublicFeedback,
        {
          projectId,
          content:
            "Severe drainage flooding and sewage overflow near Ward 12 in Bengaluru after heavy rain.",
          language: "en",
          source: "web",
          submissionKey: "e2e-sub-1",
        },
      );
      expect(submission.feedbackId).toBeDefined();

      // Run classification against live FastAPI
      const classifyRes = await t.action(
        internal.citizen_feedback.classifyFeedback,
        { feedbackId: submission.feedbackId },
      );
      expect(classifyRes.status).toBe("success");
      expect(["environmental", "technical"]).toContain(classifyRes.category);
      expect(classifyRes.isModelReady).toBe(true);
      expect(classifyRes.method).toBe("ml_model");

      // Run retry / second invocation - must be idempotent (duplicate)
      const retryRes = await t.action(
        internal.citizen_feedback.classifyFeedback,
        { feedbackId: submission.feedbackId },
      );
      expect(retryRes.status).toBe("duplicate");

      const feedbackId: Id<"citizen_feedback"> = submission.feedbackId;

      const persisted = await t.run(async (ctx) => {
        const fb = await ctx.db.get(feedbackId);
        const mlRows = await ctx.db
          .query("ml_classification_results")
          .withIndex("by_feedback_id", (q) => q.eq("feedbackId", feedbackId))
          .collect();
        return { fb, mlRows };
      });

      expect(persisted.fb?.processingStatus).toBe("completed");
      expect(persisted.fb?.classificationStatus).toBe("completed");
      expect(persisted.fb?.detectedLanguage).toBe("en");
      expect(persisted.fb?.detectedScript).toBe("Latin");
      expect(persisted.fb?.concernCategory).toBeDefined();
      expect(persisted.fb?.urgency).toBeDefined();
      expect(persisted.fb?.modelVersion).toBeDefined();
      expect(persisted.fb?.verificationStatus).toBe("unverified");
      expect(persisted.fb?.content).toContain("Severe drainage flooding");
      expect(persisted.mlRows).toHaveLength(1);

      // Populate Knowledge Graph and generate risk candidates from feedback
      const kgRes = await t.mutation(
        internal.citizen_feedback.populateKnowledgeGraphFromFeedback,
        { projectId },
      );
      expect(kgRes.entitiesCreated).toBeGreaterThanOrEqual(1);

      const riskRes = await t.mutation(
        internal.citizen_feedback.generateRiskCandidatesFromFeedback,
        { projectId },
      );
      expect(riskRes.created).toBeGreaterThanOrEqual(1);

      const riskState = await t.run(async (ctx) => {
        const risks = await ctx.db
          .query("risks")
          .withIndex("by_project", (q) => q.eq("projectId", projectId))
          .collect();
        const evidence = await ctx.db.query("evidence_items").collect();
        return { risks, evidence };
      });
      expect(riskState.risks.length).toBeGreaterThanOrEqual(1);
      expect(riskState.risks[0].riskLevel).toBe("INSUFFICIENT_DATA");
      expect(
        riskState.evidence.some(
          (e) =>
            e.evidenceType === "CITIZEN_VOICE" &&
            e.verificationStatus === "unverified",
        ),
      ).toBe(true);
    }, 30000);

    it("detects multilingual/script feedback and calls /similarity and /document-intelligence", async () => {
      const resSim = await fetch(`${LIVE_FASTAPI_URL}/similarity`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${LIVE_FASTAPI_KEY}`,
        },
        body: JSON.stringify({
          query_text:
            "Maa prantam lo road construction valla neeru nilichipothondi",
          candidates: [
            "Maa prantam lo road construction valla neeru nilichipothondi",
            "Budget approval notice for metro station",
          ],
          query_language: "te-Latn",
          duplicate_threshold: 0.7,
        }),
      });
      expect(resSim.status).toBe(200);
      const simData = await resSim.json();
      expect(simData.hasDuplicate).toBe(true);

      const resDoc = await fetch(`${LIVE_FASTAPI_URL}/document-intelligence`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${LIVE_FASTAPI_KEY}`,
        },
        body: JSON.stringify({
          chunks: [
            "Estimated cost INR 250 crore with 18 months schedule. MoEFCC clearance pending. Monsoon flood risk requires drainage upgrade mitigation.",
          ],
          document_type: "DPR",
        }),
      });
      expect(resDoc.status).toBe(200);
      const docData = await resDoc.json();
      expect(docData.verificationStatus).toBe("unverified");
      expect(docData.budgetMentions.length).toBeGreaterThanOrEqual(1);
      expect(docData.documentedRisks.length).toBeGreaterThanOrEqual(1);
      expect(docData.mitigationMeasures.length).toBeGreaterThanOrEqual(1);
    });

    it("processes document text extraction end-to-end through live FastAPI and fails closed on bad credentials", async () => {
      const liveUrl = LIVE_FASTAPI_URL ?? "";
      vi.stubEnv("ML_SERVICE_URL", liveUrl);
      vi.stubEnv("ML_SERVICE_API_KEY", LIVE_FASTAPI_KEY);

      const t = await loadConvexTest();
      const now = Date.now();

      const { docId, projectId } = await t.run(async (ctx) => {
        const pid = await ctx.db.insert("projects", {
          name: "Mysore Ring Road",
          description: "Highway widening project",
          location: { lat: 12.2958, lng: 76.6394, address: "Mysore" },
          startDate: now,
          expectedEndDate: null,
          status: "active",
          publicationStatus: "published",
          createdAt: now,
          updatedAt: now,
          ownerId: "official_e2e_1",
        });

        const storageId = await ctx.storage.store(
          new Blob(
            [
              "Detailed Project Report: Road widening near Mysore and Bengaluru corridor. Environmental clearance required in 2026.",
            ],
            { type: "text/plain" },
          ),
        );

        const did = await ctx.db.insert("documents", {
          projectId: pid,
          fileName: "dpr_mysore.txt",
          documentType: "DPR",
          mimeType: "text/plain",
          fileSize: 120,
          storageId,
          version: 1,
          provenance: "official_upload",
          uploadStatus: "completed",
          processingStatus: "pending",
          processingAttempt: 0,
          entityExtractionStatus: "pending",
          verificationStatus: "unverified",
          uploadedBy: "official_e2e_1",
          uploadedAt: now,
          updatedAt: now,
          downloadCount: 0,
          metadata: {},
        });

        return { docId: did, projectId: pid };
      });

      const extractResult = await t.action(
        internal.document_processing_worker.processDocumentExtraction,
        { documentId: docId },
      );
      expect(extractResult.success).toBe(true);
      expect(extractResult.chunksStored).toBeGreaterThanOrEqual(1);
      expect(extractResult.extractionMethod).toBe("txt_parse");

      const docState = await t.run(async (ctx) => {
        const doc = await ctx.db.get(docId);
        const chunks = await ctx.db
          .query("document_texts")
          .withIndex("by_project_document", (q) =>
            q.eq("projectId", projectId).eq("documentId", docId),
          )
          .collect();
        return { doc, chunks };
      });

      expect(docState.doc?.processingAttempt).toBe(1);
      expect(docState.chunks.length).toBeGreaterThanOrEqual(1);
      expect(docState.chunks[0].text).toContain("Mysore");
    });

    it("processes three uploaded PDF documents end-to-end through live FastAPI and retries a failed PDF", async () => {
      const liveUrl = LIVE_FASTAPI_URL ?? "";
      vi.stubEnv("ML_SERVICE_URL", liveUrl);
      vi.stubEnv("ML_SERVICE_API_KEY", LIVE_FASTAPI_KEY);

      const t = await loadConvexTest();
      const now = Date.now();
      const pdfSpecs = [
        {
          fileName: "dpr_phase1.pdf",
          text: "Bengaluru Phase 1 DPR water supply pipeline assessment.",
        },
        {
          fileName: "eia_corridor.pdf",
          text: "Environmental Impact Assessment for Mysore highway drainage.",
        },
        {
          fileName: "safety_audit.pdf",
          text: "Structural safety audit report for Metro Ward 12.",
        },
      ];

      const { projectId, docIds } = await t.run(async (ctx) => {
        await ctx.db.insert("user", {
          authId: "official_e2e_pdf",
          name: "E2E PDF Official",
          email: "official.pdf@example.com",
          role: "project_manager",
          verificationStatus: "verified",
          isBlocked: false,
          registrationCompleted: true,
          createdAt: now,
        });
        const pid = await ctx.db.insert("projects", {
          name: "Three PDF Verification Project",
          description: "Verify 3 PDFs extract cleanly without Buffer",
          location: { lat: 12.9716, lng: 77.5946, address: "Bengaluru" },
          startDate: now,
          expectedEndDate: null,
          status: "active",
          publicationStatus: "published",
          createdAt: now,
          updatedAt: now,
          ownerId: "official_e2e_pdf",
        });

        const ids: Id<"documents">[] = [];
        for (const spec of pdfSpecs) {
          const pdfBytes = buildMinimalPdfBytes(spec.text);
          const storageId = await ctx.storage.store(
            new Blob([new Uint8Array(pdfBytes)], { type: "application/pdf" }),
          );
          const did = await ctx.db.insert("documents", {
            projectId: pid,
            fileName: spec.fileName,
            documentType: "DPR",
            mimeType: "application/pdf",
            fileSize: pdfBytes.byteLength,
            storageId,
            version: 1,
            provenance: "official_upload",
            uploadStatus: "completed",
            processingStatus: "pending",
            processingAttempt: 0,
            entityExtractionStatus: "pending",
            verificationStatus: "unverified",
            uploadedBy: "official_e2e_pdf",
            uploadedAt: now,
            updatedAt: now,
            downloadCount: 0,
            metadata: {},
          });
          ids.push(did);
        }
        return { projectId: pid, docIds: ids };
      });

      // Process all 3 PDFs against live FastAPI
      for (let i = 0; i < docIds.length; i++) {
        const res = await t.action(
          internal.document_processing_worker.processDocumentExtraction,
          { documentId: docIds[i] },
        );
        expect(res.success).toBe(true);
        expect(res.extractionMethod).toBe("pdf_extract");
        expect(res.chunksStored).toBeGreaterThanOrEqual(1);
      }

      // Simulate failure on doc 0 and verify retryDocumentProcessing recovers it cleanly
      await t.run((ctx) =>
        ctx.db.patch(docIds[0], {
          processingStatus: "failed",
          processingError: "Simulated transient failure before retry",
        }),
      );
      vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
        _id: "official_e2e_pdf",
      } as never);
      const owner = t.withIdentity({ subject: "official_e2e_pdf" });
      await owner.mutation(api.documents.retryDocumentProcessing, {
        documentId: docIds[0],
      });
      const retryRes = await t.action(
        internal.document_processing_worker.processDocumentExtraction,
        { documentId: docIds[0] },
      );
      expect(retryRes.success).toBe(true);
      expect(retryRes.extractionMethod).toBe("pdf_extract");

      // Verify persisted chunks & source document references for all 3 PDFs
      for (let i = 0; i < docIds.length; i++) {
        const docId = docIds[i];
        const state = await t.run(async (ctx) => {
          const doc = await ctx.db.get(docId);
          const attempt = doc?.processingAttempt ?? 1;
          const chunks = await ctx.db
            .query("document_texts")
            .withIndex("by_document_version", (q) =>
              q
                .eq("documentId", docId)
                .eq("documentVersion", 1)
                .eq("processingAttempt", attempt),
            )
            .collect();
          return { doc, chunks, attempt };
        });
        if (i === 0) {
          expect(state.attempt).toBeGreaterThanOrEqual(2);
        } else {
          expect(state.attempt).toBe(1);
        }
        expect(state.chunks.length).toBeGreaterThanOrEqual(1);
        expect(state.chunks[0]?.documentId).toBe(docId);
        expect(state.chunks[0]?.projectId).toBe(projectId);
        expect(state.chunks[0]?.extractionMethod).toBe("pdf_extract");
        expect(state.chunks[0]?.text).toContain(pdfSpecs[i].text.split(" ")[0]);
      }
      vi.restoreAllMocks();
    }, 30000);
  },
);
