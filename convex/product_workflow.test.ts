import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { authComponent } from "./auth";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

type Role =
  | "admin"
  | "department_admin"
  | "project_manager"
  | "analyst"
  | "citizen";

async function seedUser(
  t: ReturnType<typeof convexTest>,
  authId: string,
  role: Role,
  extra: Record<string, unknown> = {},
) {
  await t.run(async (ctx) => {
    await ctx.db.insert("user", {
      authId,
      name: `${role} user`,
      email: `${authId}@example.invalid`,
      role,
      verificationStatus: "verified",
      isBlocked: false,
      registrationCompleted: true,
      createdAt: 1,
      ...extra,
    } as never);
  });
}

function asUser(t: ReturnType<typeof convexTest>, authId: string) {
  vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
    _id: authId,
  } as never);
  return t.withIdentity({ subject: authId });
}

async function seedProject(
  t: ReturnType<typeof convexTest>,
  ownerId: string,
  overrides: Record<string, unknown> = {},
) {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("projects", {
      name: "Ring Road Extension",
      description: "A new ring road to reduce congestion on the east side.",
      location: { lat: 1, lng: 1, address: "East Bengaluru" },
      startDate: Date.UTC(2027, 0, 1),
      expectedEndDate: Date.UTC(2029, 5, 30),
      status: "planning",
      publicationStatus: "draft",
      createdAt: 1,
      updatedAt: 1,
      ownerId,
      category: "Roads",
      state: "Karnataka",
      district: "Bengaluru Urban",
      ...overrides,
    } as never);
  });
}

describe("Planned lifecycle and publication rules", () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it("moves draft to planned to published and keeps planned projects private", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "pm1", "project_manager");
    const projectId = await seedProject(t, "pm1");
    const pm = asUser(t, "pm1");

    await pm.mutation(api.projects.setProjectPlanned, { projectId });
    expect(await t.query(api.projects.listPublishedProjects, {})).toHaveLength(
      0,
    );
    expect(
      await t.query(api.projects.getPublishedProject, { projectId }),
    ).toBeNull();

    await pm.mutation(api.projects.publishProject, { projectId });
    const published = await t.query(api.projects.getPublishedProject, {
      projectId,
    });
    expect(published?.publicationStatus).toBe("published");
    expect(published?.publishedAt).toBeTypeOf("number");
    expect(published?.state).toBe("Karnataka");
  });

  it("rejects publishing an incomplete project and names what is missing", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "pm1", "project_manager");
    const projectId = await seedProject(t, "pm1", {
      category: undefined,
      district: undefined,
    });
    const pm = asUser(t, "pm1");

    const readiness = await pm.query(api.projects.getPublishReadiness, {
      projectId,
    });
    expect(readiness.ready).toBe(false);
    expect(readiness.missing).toEqual(
      expect.arrayContaining(["category", "district"]),
    );
    await expect(
      pm.mutation(api.projects.publishProject, { projectId }),
    ).rejects.toThrow(/Cannot publish: missing category, district/);
  });

  it("does not let an edit strip required fields from a published project", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "pm1", "project_manager");
    const projectId = await seedProject(t, "pm1");
    const pm = asUser(t, "pm1");
    await pm.mutation(api.projects.publishProject, { projectId });

    await expect(
      pm.mutation(api.projects.updateProject, {
        projectId,
        expectedEndDate: null,
        category: "",
      }),
    ).rejects.toThrow(/Cannot publish: missing category/);
    await pm.mutation(api.projects.updateProject, {
      projectId,
      expectedEndDate: null,
      city: "Bengaluru",
    });

    const activity = await pm.query(api.projects.getProjectActivity, {
      projectId,
    });
    expect(activity.map((a: { action: string }) => a.action)).toEqual(
      expect.arrayContaining(["project.published", "project.updated"]),
    );
  });

  it("blocks citizens from changing publication state", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "pm1", "project_manager");
    await seedUser(t, "c1", "citizen");
    const projectId = await seedProject(t, "pm1");
    const citizen = asUser(t, "c1");
    await expect(
      citizen.mutation(api.projects.setProjectPlanned, { projectId }),
    ).rejects.toThrow();
    await expect(
      citizen.mutation(api.projects.publishProject, { projectId }),
    ).rejects.toThrow();
  });
});

describe("Profile completion", () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it("completes a citizen profile without changing role or verification", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "c1", "citizen", {
      registrationCompleted: false,
      verificationStatus: "unverified",
    });
    const citizen = asUser(t, "c1");
    await citizen.mutation(api.profile.saveMyProfile, {
      name: "Asha Rao",
      preferredLanguage: "kn",
      state: "Karnataka",
      district: "Mysuru",
      phone: "+91 98765 43210",
    });
    const profile = await citizen.query(api.profile.getMyProfile, {});
    expect(profile).toMatchObject({
      name: "Asha Rao",
      role: "citizen",
      verificationStatus: "unverified",
      registrationCompleted: true,
      preferredLanguage: "kn",
    });
  });

  it("requires designation for officials and validates the phone number", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "a1", "analyst", { registrationCompleted: false });
    const analyst = asUser(t, "a1");
    const base = {
      name: "Ravi K",
      preferredLanguage: "en" as const,
      state: "Telangana",
      district: "Hyderabad",
    };
    await expect(
      analyst.mutation(api.profile.saveMyProfile, base),
    ).rejects.toThrow(/Designation/);
    await expect(
      analyst.mutation(api.profile.saveMyProfile, {
        ...base,
        designation: "Analyst",
        phone: "abc",
      }),
    ).rejects.toThrow(/Phone number/);
    await analyst.mutation(api.profile.saveMyProfile, {
      ...base,
      designation: "Analyst",
    });
  });

  it("changes only the preferred language from settings", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "c1", "citizen");
    const citizen = asUser(t, "c1");
    await citizen.mutation(api.profile.setPreferredLanguage, {
      preferredLanguage: "te-Latn",
    });
    const profile = await citizen.query(api.profile.getMyProfile, {});
    expect(profile?.preferredLanguage).toBe("te-Latn");
    expect(profile?.role).toBe("citizen");
  });

  it("rejects blocked users", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "c1", "citizen", { isBlocked: true });
    const citizen = asUser(t, "c1");
    await expect(
      citizen.mutation(api.profile.saveMyProfile, {
        name: "Blocked",
        preferredLanguage: "en",
        state: "Karnataka",
        district: "Mysuru",
      }),
    ).rejects.toThrow(/blocked/);
  });
});

describe("Citizen feedback: authenticated, pseudonymous to officials", () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  async function setup() {
    const t = convexTest(schema, modules);
    await seedUser(t, "pm1", "project_manager");
    await seedUser(t, "c1", "citizen");
    const published = await seedProject(t, "pm1", {
      publicationStatus: "published",
      publishedAt: 5,
    });
    const draft = await seedProject(t, "pm1", { publicationStatus: "draft" });
    const planned = await seedProject(t, "pm1", {
      publicationStatus: "planned",
    });
    return { t, published, draft, planned };
  }

  it("accepts feedback on published projects only", async () => {
    const { t, published, draft, planned } = await setup();
    const citizen = asUser(t, "c1");
    const ok = await citizen.mutation(
      api.citizen_portal.submitCitizenFeedback,
      {
        projectId: published,
        content: "Noise near the school worries us.",
        language: "en",
        citizenCategory: "noise_pollution",
      },
    );
    expect(ok.duplicate).toBe(false);
    await expect(
      citizen.mutation(api.citizen_portal.submitCitizenFeedback, {
        projectId: draft,
        content: "x",
        language: "en",
      }),
    ).rejects.toThrow(/published/);
    await expect(
      citizen.mutation(api.citizen_portal.submitCitizenFeedback, {
        projectId: planned,
        content: "x",
        language: "en",
      }),
    ).rejects.toThrow(/published/);
  });

  it("rejects empty feedback, non-citizens and repeated identical submissions", async () => {
    const { t, published } = await setup();
    const citizen = asUser(t, "c1");
    await expect(
      citizen.mutation(api.citizen_portal.submitCitizenFeedback, {
        projectId: published,
        content: "   ",
        language: "te",
      }),
    ).rejects.toThrow(/empty/);
    const args = {
      projectId: published,
      content: "ఇది ఒక సమస్య",
      language: "te" as const,
    };
    const first = await citizen.mutation(
      api.citizen_portal.submitCitizenFeedback,
      args,
    );
    const second = await citizen.mutation(
      api.citizen_portal.submitCitizenFeedback,
      args,
    );
    expect(second.duplicate).toBe(true);
    expect(second.feedbackId).toBe(first.feedbackId);

    const pm = asUser(t, "pm1");
    await expect(
      pm.mutation(api.citizen_portal.submitCitizenFeedback, {
        projectId: published,
        content: "official",
        language: "en",
      }),
    ).rejects.toThrow();
  });

  it("shows officials a pseudonym, never the submitter id, and shows the citizen their own history", async () => {
    const { t, published } = await setup();
    const citizen = asUser(t, "c1");
    const { feedbackId } = await citizen.mutation(
      api.citizen_portal.submitCitizenFeedback,
      {
        projectId: published,
        content: "Water logging every monsoon.",
        language: "en",
        citizenCategory: "water_drainage",
      },
    );

    const mine = await citizen.query(api.citizen_feedback.listMyFeedback, {});
    expect(mine[0]).toMatchObject({
      citizenStatus: "submitted",
      citizenCategory: "water_drainage",
      projectName: "Ring Road Extension",
    });

    const pm = asUser(t, "pm1");
    const listed = await pm.query(api.citizen_feedback.listProjectFeedback, {
      projectId: published,
    });
    expect(listed[0].citizenAlias).toMatch(/^Citizen-[0-9A-F]{6}$/);
    expect(JSON.stringify(listed)).not.toContain("c1");
    expect("submittedBy" in listed[0]).toBe(false);

    const notes = await pm.query(api.notifications.listMyNotifications, {});
    expect(notes[0].type).toBe("feedback.new");
    expect(
      await pm.query(api.notifications.getUnreadNotificationCount, {}),
    ).toBe(1);
    await pm.mutation(api.notifications.markAllNotificationsRead, {});
    expect(
      await pm.query(api.notifications.getUnreadNotificationCount, {}),
    ).toBe(0);

    await pm.mutation(api.citizen_portal.setFeedbackResolution, {
      feedbackId,
      resolutionStatus: "addressed",
    });
    const after = await asUser(t, "c1").query(
      api.citizen_feedback.getMyFeedbackStatus,
      { feedbackId },
    );
    expect(after.citizenStatus).toBe("addressed");
  });

  it("only exposes identity to admins with a justification, and logs it", async () => {
    const { t, published } = await setup();
    await seedUser(t, "adm", "admin");
    const { feedbackId } = await asUser(t, "c1").mutation(
      api.citizen_portal.submitCitizenFeedback,
      {
        projectId: published,
        content: "Land acquisition notice unclear.",
        language: "en",
      },
    );
    const pm = asUser(t, "pm1");
    await expect(
      pm.mutation(api.citizen_portal.revealFeedbackSubmitter, {
        feedbackId,
        justification: "I am curious about this",
      }),
    ).rejects.toThrow();
    const admin = asUser(t, "adm");
    await expect(
      admin.mutation(api.citizen_portal.revealFeedbackSubmitter, {
        feedbackId,
        justification: "short",
      }),
    ).rejects.toThrow(/justification/);
    const revealed = await admin.mutation(
      api.citizen_portal.revealFeedbackSubmitter,
      {
        feedbackId,
        justification: "Court order requires identity disclosure",
      },
    );
    expect(revealed.email).toBe("c1@example.invalid");
    const log = await admin.query(api.audit.listAuditLogs, {});
    expect(log[0].action).toBe("feedback.identity_revealed");
  });
});

describe("Public documents and citizen Q&A", () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  async function setup() {
    const t = convexTest(schema, modules);
    await seedUser(t, "pm1", "project_manager");
    await seedUser(t, "c1", "citizen");
    const projectId = await seedProject(t, "pm1", {
      publicationStatus: "published",
      publishedAt: 5,
      estimatedBudget: 5000000,
      showBudgetPublicly: false,
      objectives: "Reduce travel time",
    });
    const mkDoc = async (
      name: string,
      visibility: "public" | "internal" | undefined,
      text: string,
    ) =>
      await t.run(async (ctx) => {
        const documentId = await ctx.db.insert("documents", {
          projectId,
          fileName: name,
          documentType: "DPR",
          mimeType: "application/pdf",
          fileSize: 10,
          storageId: "s",
          version: 1,
          provenance: "test",
          uploadStatus: "completed",
          processingStatus: "completed",
          processingAttempt: 0,
          entityExtractionStatus: "pending",
          totalChunks: 1,
          verificationStatus: "unverified",
          uploadedBy: "pm1",
          uploadedAt: 1,
          updatedAt: 1,
          downloadCount: 0,
          metadata: {},
          visibility,
        } as never);
        await ctx.db.insert("document_texts", {
          documentId,
          projectId,
          documentVersion: 1,
          processingAttempt: 0,
          chunkIndex: 0,
          text,
          extractionMethod: "pdf_extract",
          extractedAt: 1,
        } as never);
        return documentId;
      });
    await mkDoc(
      "public-summary.pdf",
      "public",
      "The flyover will include pedestrian underpasses.",
    );
    await mkDoc(
      "internal-notes.pdf",
      "internal",
      "CONFIDENTIAL contractor penalty clause underpasses.",
    );
    await mkDoc("legacy.pdf", undefined, "Legacy document about underpasses.");
    return { t, projectId };
  }

  it("lists only public documents of published projects", async () => {
    const { t, projectId } = await setup();
    const docs = await t.query(api.documents.listPublicProjectDocuments, {
      projectId,
    });
    expect(docs.map((d: { fileName: string }) => d.fileName)).toEqual([
      "public-summary.pdf",
    ]);
    await t.run(async (ctx) =>
      ctx.db.patch(projectId, { publicationStatus: "planned" }),
    );
    expect(
      await t.query(api.documents.listPublicProjectDocuments, { projectId }),
    ).toEqual([]);
  });

  it("answers from public facts and public documents, never internal ones or budget that is not public", async () => {
    const { t, projectId } = await setup();
    const citizen = asUser(t, "c1");
    const res = await citizen.mutation(api.citizen_qa.askProjectQuestion, {
      projectId,
      question:
        "When will it be completed and what is the budget? Any underpasses?",
      language: "en",
    });
    const text = JSON.stringify(res.answer);
    expect(res.insufficientEvidence).toBe(false);
    expect(text).toContain("2029-06-30");
    expect(text).toContain("budget has not been made public");
    expect(text).not.toContain("5,000,000");
    expect(text).toContain("pedestrian underpasses");
    expect(text).not.toContain("CONFIDENTIAL");
    expect(text).not.toContain("Legacy document");

    const history = await citizen.query(
      api.citizen_qa.getProjectQuestionHistory,
      { projectId },
    );
    expect(history).toHaveLength(1);
  });

  it("returns the unavailable-information message when nothing supports an answer", async () => {
    const { t, projectId } = await setup();
    const res = await asUser(t, "c1").mutation(
      api.citizen_qa.askProjectQuestion,
      {
        projectId,
        question: "Zebra xylophone quartz",
        language: "en",
      },
    );
    expect(res.insufficientEvidence).toBe(true);
    expect(res.answer[0].text).toMatch(/couldn't find verified information/);
  });

  it("restricts Q&A to signed-in citizens and published projects", async () => {
    const { t, projectId } = await setup();
    await expect(
      asUser(t, "pm1").mutation(api.citizen_qa.askProjectQuestion, {
        projectId,
        question: "What is this?",
        language: "en",
      }),
    ).rejects.toThrow();
    await t.run(async (ctx) =>
      ctx.db.patch(projectId, { publicationStatus: "draft" }),
    );
    await expect(
      asUser(t, "c1").mutation(api.citizen_qa.askProjectQuestion, {
        projectId,
        question: "What is this?",
        language: "en",
      }),
    ).rejects.toThrow(/published/);
    await expect(
      asUser(t, "c1").mutation(api.citizen_qa.askProjectQuestion, {
        projectId,
        question: "?",
        language: "en",
      }),
    ).rejects.toThrow();
  });
});

describe("Password reset queue (no email provider)", () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it("queues requests for admins, hides the token in the list and audits reveals", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "adm", "admin");
    await seedUser(t, "c1", "citizen");
    await t.mutation(internal.password_reset.recordRequest, {
      userAuthId: "c1",
      email: "c1@example.invalid",
      token: "secret-token",
      expiresAt: Date.now() + 60_000,
    });
    await expect(
      asUser(t, "c1").query(api.password_reset.listPasswordResetRequests, {}),
    ).rejects.toThrow();

    const admin = asUser(t, "adm");
    const list = await admin.query(
      api.password_reset.listPasswordResetRequests,
      {},
    );
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain("secret-token");

    const revealed = await admin.mutation(
      api.password_reset.revealPasswordResetToken,
      { requestId: list[0]._id },
    );
    expect(revealed.token).toBe("secret-token");
    const log = await admin.query(api.audit.listAuditLogs, {});
    expect(log[0].action).toBe("password_reset.token_revealed");
  });

  it("refuses to reveal an expired request", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "adm", "admin");
    await t.mutation(internal.password_reset.recordRequest, {
      userAuthId: "c1",
      email: "c1@example.invalid",
      token: "old",
      expiresAt: Date.now() - 1000,
    });
    const admin = asUser(t, "adm");
    const list = await admin.query(
      api.password_reset.listPasswordResetRequests,
      {},
    );
    expect(list[0].status).toBe("expired");
    await expect(
      admin.mutation(api.password_reset.revealPasswordResetToken, {
        requestId: list[0]._id,
      }),
    ).rejects.toThrow(/expired/);
  });
});


describe("Official dashboards, queues, assignments and admin tools", () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  async function seed() {
    const t = convexTest(schema, modules);
    const deptA = await t.run(async (ctx) =>
      ctx.db.insert("departments", { name: "Roads", description: "Roads dept", code: "RD", isActive: true, createdAt: 1, updatedAt: 1, createdBy: "adm" } as never),
    );
    const deptB = await t.run(async (ctx) =>
      ctx.db.insert("departments", { name: "Water", description: "Water dept", code: "WT", isActive: true, createdAt: 1, updatedAt: 1, createdBy: "adm" } as never),
    );
    await seedUser(t, "adm", "admin");
    await seedUser(t, "pm1", "project_manager", { departmentId: deptA });
    await seedUser(t, "pm2", "project_manager", { departmentId: deptA });
    await seedUser(t, "pmOther", "project_manager", { departmentId: deptB });
    await seedUser(t, "da1", "department_admin", { departmentId: deptA });
    await seedUser(t, "an1", "analyst");
    await seedUser(t, "c1", "citizen");
    const mine = await seedProject(t, "pm1", { departmentId: deptA, publicationStatus: "published", publishedAt: 5 });
    const planned = await seedProject(t, "pm1", { departmentId: deptA, publicationStatus: "planned" });
    const others = await seedProject(t, "pmOther", { departmentId: deptB, publicationStatus: "published", publishedAt: 5 });
    await t.run(async (ctx) => {
      for (const projectId of [mine, others]) {
        await ctx.db.insert("project_members", { projectId, userId: projectId === mine ? "pm1" : "pmOther", role: "owner", joinedAt: 1 } as never);
      }
    });
    return { t, deptA, deptB, mine, planned, others };
  }

  async function addFeedback(t: ReturnType<typeof convexTest>, projectId: unknown, over: Record<string, unknown> = {}) {
    return await t.run(async (ctx) =>
      ctx.db.insert("citizen_feedback", {
        projectId, content: "The noise near the school is a problem for children.", language: "en", source: "web",
        submittedBy: "c1", submittedAt: Date.now(), processingStatus: "pending", classificationStatus: "pending",
        entitiesStatus: "pending", humanReviewStatus: "pending", reviewHistory: [], verificationStatus: "unverified",
        ...over,
      } as never),
    );
  }

  it("counts only the projects a role can see", async () => {
    const { t, mine } = await seed();
    await addFeedback(t, mine);
    await addFeedback(t, mine, { classificationStatus: "completed", category: "social", humanReviewStatus: "flagged" });

    const pm = await asUser(t, "pm1").query(api.officials.getOfficialOverview, {});
    expect(pm.projects).toMatchObject({ total: 2, published: 1, planned: 1 });
    expect(pm.feedback).toMatchObject({ total: 2, awaitingReview: 1, flagged: 1, unclassified: 1 });
    expect(pm.attention.map((a: { kind: string }) => a.kind)).toContain("awaiting_publication");

    const da = await asUser(t, "da1").query(api.officials.getOfficialOverview, {});
    expect(da.projects.total).toBe(2);
    const analyst = await asUser(t, "an1").query(api.officials.getOfficialOverview, {});
    expect(analyst.projects.total).toBe(3);
    await expect(asUser(t, "c1").query(api.officials.getOfficialOverview, {})).rejects.toThrow();
  });

  it("builds a feedback queue with filters, pseudonyms and no real identity", async () => {
    const { t, mine, others } = await seed();
    await addFeedback(t, mine);
    await addFeedback(t, mine, { classificationStatus: "completed", category: "social", humanReviewStatus: "reviewed" });
    await addFeedback(t, others);

    const pm = asUser(t, "pm1");
    const all = await pm.query(api.officials.listFeedbackQueue, { filter: "all" });
    expect(all).toHaveLength(2);
    expect(all[0].citizenAlias).toMatch(/^Citizen-[0-9A-F]{6}$/);
    expect(JSON.stringify(all)).not.toContain("c1");
    expect(await pm.query(api.officials.listFeedbackQueue, { filter: "needs_review" })).toHaveLength(1);
    expect(await pm.query(api.officials.listFeedbackQueue, { filter: "unclassified" })).toHaveLength(1);
    expect(await asUser(t, "an1").query(api.officials.listFeedbackQueue, { filter: "all" })).toHaveLength(3);
  });

  it("reports which method classified a feedback item", async () => {
    const { t, mine } = await seed();
    const feedbackId = await addFeedback(t, mine);
    await t.run(async (ctx) =>
      ctx.db.insert("ml_classification_results", {
        feedbackId, category: "social", confidence: 0.6, method: "keyword", recordedAt: 1, isModelReady: false,
      } as never),
    );
    const res = await asUser(t, "pm1").query(api.officials.getFeedbackClassification, { feedbackId });
    expect(res).toMatchObject({ method: "keyword", isModelReady: false });
    await expect(asUser(t, "pmOther").query(api.officials.getFeedbackClassification, { feedbackId })).rejects.toThrow();
  });

  it("lets a department admin reassign a project inside the department only", async () => {
    const { t, mine, others } = await seed();
    const pm2 = await t.run(async (ctx) => (await ctx.db.query("user").collect()).find((u) => u.authId === "pm2"));
    const outsider = await t.run(async (ctx) => (await ctx.db.query("user").collect()).find((u) => u.authId === "pmOther"));
    const list = await asUser(t, "da1").query(api.officials.listDepartmentOfficials, {});
    expect(list.map((u: { authId: string }) => u.authId).sort()).toEqual(["da1", "pm1", "pm2"]);

    await asUser(t, "da1").mutation(api.officials.assignProjectManager, { projectId: mine, userId: pm2!._id });
    const after = await t.run(async (ctx) => ctx.db.get(mine));
    expect(after?.ownerId).toBe("pm2");
    const notes = await asUser(t, "pm2").query(api.notifications.listMyNotifications, {});
    expect(notes[0].type).toBe("project.assigned");

    await expect(asUser(t, "da1").mutation(api.officials.assignProjectManager, { projectId: mine, userId: outsider!._id })).rejects.toThrow(/department/);
    await expect(asUser(t, "da1").mutation(api.officials.assignProjectManager, { projectId: others, userId: pm2!._id })).rejects.toThrow(/Department scope/);
    await expect(asUser(t, "pm1").mutation(api.officials.assignProjectManager, { projectId: mine, userId: pm2!._id })).rejects.toThrow();
  });

  it("verifies officials only by administrators and keeps citizens out", async () => {
    const { t } = await seed();
    const pm = await t.run(async (ctx) => (await ctx.db.query("user").collect()).find((u) => u.authId === "pm1"));
    const citizen = await t.run(async (ctx) => (await ctx.db.query("user").collect()).find((u) => u.authId === "c1"));
    await t.run(async (ctx) => ctx.db.patch(pm!._id, { verificationStatus: "unverified" }));

    const summary = await asUser(t, "adm").query(api.officials.getPlatformSummary, {});
    expect(summary.pendingVerification.map((u: { email: string }) => u.email)).toContain("pm1@example.invalid");
    await asUser(t, "adm").mutation(api.officials.setVerificationStatus, { userId: pm!._id, status: "verified" });
    expect((await t.run(async (ctx) => ctx.db.get(pm!._id)))?.verificationStatus).toBe("verified");
    await expect(asUser(t, "adm").mutation(api.officials.setVerificationStatus, { userId: citizen!._id, status: "verified" })).rejects.toThrow(/officials/);
    await expect(asUser(t, "da1").mutation(api.officials.setVerificationStatus, { userId: pm!._id, status: "verified" })).rejects.toThrow();
    await expect(asUser(t, "da1").query(api.officials.getPlatformSummary, {})).rejects.toThrow();

    const log = await asUser(t, "adm").query(api.audit.listAuditLogs, {});
    expect(log[0]).toMatchObject({ action: "user.verified", actorName: "admin user" });
  });
});


describe("Requesting official access", () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it("lets a citizen ask for a role without getting it, and an admin decides", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "adm", "admin");
    await seedUser(t, "c1", "citizen");
    const user = await t.run(async (ctx) => (await ctx.db.query("user").collect()).find((u) => u.authId === "c1"));

    await asUser(t, "c1").mutation(api.profile.requestOfficialRole, { role: "analyst" });
    const mine = await asUser(t, "c1").query(api.profile.getMyProfile, {});
    expect(mine).toMatchObject({ role: "citizen", requestedRole: "analyst" });
    const notes = await asUser(t, "adm").query(api.notifications.listMyNotifications, {});
    expect(notes[0].type).toBe("access.requested");

    await expect(
      asUser(t, "c1").mutation(api.officials.resolveRoleRequest, { userId: user!._id, decision: "approve" }),
    ).rejects.toThrow();
    const summary = await asUser(t, "adm").query(api.officials.getPlatformSummary, {});
    expect(summary.pendingRoleRequests).toHaveLength(1);

    await asUser(t, "adm").mutation(api.officials.resolveRoleRequest, { userId: user!._id, decision: "approve" });
    const after = await t.run(async (ctx) => ctx.db.get(user!._id));
    expect(after).toMatchObject({ role: "analyst" });
    expect(after?.requestedRole).toBeUndefined();
    await expect(
      asUser(t, "adm").mutation(api.officials.resolveRoleRequest, { userId: user!._id, decision: "approve" }),
    ).rejects.toThrow(/no pending request/);
  });

  it("keeps rejected and cancelled requests from changing the role, and blocks officials from asking", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "adm", "admin");
    await seedUser(t, "c1", "citizen");
    await seedUser(t, "an1", "analyst");
    const user = await t.run(async (ctx) => (await ctx.db.query("user").collect()).find((u) => u.authId === "c1"));

    await asUser(t, "c1").mutation(api.profile.requestOfficialRole, { role: "project_manager" });
    await asUser(t, "adm").mutation(api.officials.resolveRoleRequest, { userId: user!._id, decision: "reject" });
    expect((await t.run(async (ctx) => ctx.db.get(user!._id)))).toMatchObject({ role: "citizen" });

    await asUser(t, "c1").mutation(api.profile.requestOfficialRole, { role: "analyst" });
    await asUser(t, "c1").mutation(api.profile.cancelOfficialRoleRequest, {});
    expect((await asUser(t, "c1").query(api.profile.getMyProfile, {}))?.requestedRole).toBeNull();
    await expect(asUser(t, "an1").mutation(api.profile.requestOfficialRole, { role: "analyst" })).rejects.toThrow(/already have/);
  });

  it("creates the first admin only through the internal bootstrap function", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, "c1", "citizen");
    await expect(t.mutation(internal.admin_setup.promoteToAdmin, { email: "nobody@example.invalid" })).rejects.toThrow(/Sign up/);
    const res = await t.mutation(internal.admin_setup.promoteToAdmin, { email: "C1@example.invalid" });
    expect(res.role).toBe("admin");
    const me = await asUser(t, "c1").query(api.profile.getMyProfile, {});
    expect(me).toMatchObject({ role: "admin", verificationStatus: "verified" });
  });
});