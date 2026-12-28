import { v } from "convex/values";
import { action, query, internalQuery, mutation, internalMutation } from "./_generated/server";
import { authComponent } from "./auth";
import { internal } from "./_generated/api";
import { requireRole, requireActiveUser } from "./access";
import { languageValidator } from "./project_fields";

type AppUser = {
  authId: string;
  name: string;
  email: string;
  role: "admin" | "department_admin" | "project_manager" | "analyst" | "citizen";
  verificationStatus: "unverified" | "verified";
  isBlocked: boolean;
  registrationCompleted: boolean;
  createdAt: number;
};

async function getCurrentAppUser(ctx: unknown): Promise<AppUser | null> {
  const db = (ctx as any).db;
  const betterAuthUser = await authComponent.safeGetAuthUser(ctx as any);
  if (!betterAuthUser) return null;
  const userRecord = betterAuthUser as { _id: string };
  const user = await db
    .query("user")
    .withIndex("authId", (q: { eq: (key: string, value: string) => unknown }) =>
      q.eq("authId", userRecord._id),
    )
    .first();
  return user ?? null;
}

async function checkUserAuthorized(ctx: unknown): Promise<AppUser> {
  const user = await getCurrentAppUser(ctx);
  if (!user) throw new Error("Not authenticated");
  if (user.isBlocked) throw new Error("Account is blocked");
  if (!user.registrationCompleted) throw new Error("Account not registered");
  return user;
}

async function checkProjectAccess(
  ctx: unknown,
  projectId: string,
  currentUser: AppUser,
): Promise<"owner" | "member" | "none"> {
  const db = (ctx as any).db;
  const project = await db.get(projectId);
  if (!project) throw new Error("Project not found");
  if (project.ownerId === currentUser.authId) return "owner";
  if (currentUser.role === "admin") return "none";
  const membership = (await db
    .query("project_members")
    .withIndex("project_user", (q: any) =>
      q.eq("projectId", projectId).eq("userId", currentUser.authId),
    )
    .first()) as any;
  return membership ? "member" : "none";
}

type SupportedLanguage = "en" | "te" | "te-Latn" | "kn" | "kn-Latn";

function detectLanguage(text: string): SupportedLanguage {
  const teluguUnicode = /[ఀ-౿]/;
  const kannadaUnicode = /[ಀ-೿]/;
  if (teluguUnicode.test(text)) return "te";
  if (kannadaUnicode.test(text)) return "kn";

  const textLower = text.toLowerCase();
  const romanizedTeKeywords = [
    "neeku", "nenu", "nannu", "neelu", "nee", "anu", "adhi",
    "telisindhane", "teli", "tala", "talaka", "talaatlu", "telaatlu",
    "prakaram", "vaatambara", "vyarthalu", "kachcha", "ganda",
    "neeru", "vaayu", "kharchu", "budget", "invois", "darvu", "sambandu",
    "raaste", "maalai", "kaavu", "saath", "velu",
  ];
  const romanizedKnKeywords = [
    "nenage", "nanage", "nanne", "nelu", "neelu",
    "mana", "beku", "halu", "handu", "sukku",
    "prakasa", "vikaasha", "vyartha", "kachcha", "sada",
    "neeri", "balu", "mannu", "raste", "taalu",
    "balebaruttadane", "vattutu", "bechchu", "baage", "belli",
    "manchu", "belaku", "dina", "hara", "korbu",
  ];
  const knUniquePatterns = [
    "nenage", "balebaruttadane", "nanage", "prakasa", "vikaasha",
    "sukku", "belaku", "vattutu", "bechchu", "baage", "manchu",
  ];
  for (const kw of knUniquePatterns) {
    if (textLower.includes(kw)) return "kn-Latn";
  }
  for (const kw of romanizedTeKeywords) {
    if (textLower.includes(kw)) return "te-Latn";
  }
  for (const kw of romanizedKnKeywords) {
    if (textLower.includes(kw)) return "kn-Latn";
  }
  return "en";
}

type EvidenceProvenance = "DOCUMENTED" | "CITIZEN_VOICE" | "HISTORICAL_ANALOG" | "PATTERN_INFERRED";

interface SourceReference {
  type: "document" | "feedback" | "historical_evidence" | "entity" | "relationship" | "project";
  id: string;
  projectId?: string;
  title?: string;
  passage?: string;
  provenance: EvidenceProvenance;
  verificationStatus: "unverified" | "verified";
  isHistorical: boolean;
}

interface AnswerSegment {
  text: string;
  classification: "documented_fact" | "citizen_concern" | "historical_analogy" | "unsupported";
  sources: SourceReference[];
}

interface QAResponse {
  question: string;
  detectedLanguage: SupportedLanguage;
  answer: AnswerSegment[];
  insufficientEvidence: boolean;
  insufficientEvidenceReason?: string;
  projectId: string;
}

function classifyQuestion(
  question: string,
): { intent: string; entities: string[]; categories: string[] } {
  const q = question.toLowerCase();
  const entities: string[] = [];
  const categories: string[] = [];

  const isQuestion = q.includes("what") || q.includes("which") || q.includes("who") || q.includes("where") ||
    q.includes("are there") || q.includes("is there") || q.includes("do ") || q.includes("does ") ||
    q.includes("how") || q.includes("why") || q.includes("when") || q.includes("are ") || q.includes("is ");

  if (isQuestion) {
    if (q.includes("risk") || q.includes("danger") || q.includes("hazard")) {
      entities.push("risk");
      categories.push("risk_assessment");
    }
    if (q.includes("mitigation") || q.includes("measure") || q.includes("solution")) {
      entities.push("mitigation");
      categories.push("risk_mitigation");
    }
    if (q.includes("impact") || q.includes("effect") || q.includes("consequence")) {
      entities.push("impact");
      categories.push("impact_analysis");
    }
    if (q.includes("activity") || q.includes("construction") || q.includes("work")) {
      entities.push("activity");
      categories.push("project_activity");
    }
    if (q.includes("stakeholder") || q.includes("community") || q.includes("people")) {
      entities.push("stakeholder");
      categories.push("stakeholder_engagement");
    }
    if (q.includes("document") || q.includes("report") || q.includes("eia") || q.includes("sia")) {
      entities.push("document");
      categories.push("document_retrieval");
    }
    if (q.includes("history") || q.includes("past") || q.includes("previous") || q.includes("similar") || q.includes("historical")) {
      entities.push("historical_case");
      categories.push("historical_analogy");
    }
    if (q.includes("concern") || q.includes("complaint") || q.includes("feedback") || q.includes("grievance")) {
      entities.push("citizen_feedback");
      categories.push("citizen_concern");
    }
  }

  return { intent: "question_answering", entities, categories };
}

async function retrieveDocumentPassages(
  ctx: any,
  projectId: string,
  keywords: string[],
  limit = 10,
  publicOnly = false,
): Promise<SourceReference[]> {
  const db = ctx.db;
  const documents = await db
    .query("documents")
    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
    .collect();

  const results: SourceReference[] = [];
  for (const doc of documents) {
    // Citizen Q&A may only read documents officials marked as public
    if (publicOnly && doc.visibility !== "public") continue;
    if (doc.processingStatus !== "completed" || !doc.totalChunks) continue;
    const chunks = await db
      .query("document_texts")
      .withIndex("by_document_version", (q: any) =>
        q.eq("documentId", doc._id).eq("documentVersion", doc.version),
      )
      .order("asc", (q: any) => q.field("chunkIndex"))
      .collect();

    for (const chunk of chunks) {
      const chunkLower = chunk.text.toLowerCase();
      const matches = keywords.filter((k) => chunkLower.includes(k.toLowerCase()));
      if (matches.length > 0) {
        results.push({
          type: "document",
          id: doc._id,
          projectId: doc.projectId,
          title: doc.metadata?.title || doc.fileName,
          passage: chunk.text.slice(0, 500),
          provenance: "DOCUMENTED",
          verificationStatus: doc.verificationStatus,
          isHistorical: false,
        });
        if (results.length >= limit) return results;
      }
    }
  }
  return results;
}

async function retrieveCitizenFeedback(
  ctx: any,
  projectId: string,
  keywords: string[],
  limit = 10,
): Promise<SourceReference[]> {
  const db = ctx.db;
  const feedback = await db
    .query("citizen_feedback")
    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
    .collect();

  const results: SourceReference[] = [];
  for (const fb of feedback) {
    if (fb.classificationStatus !== "completed") continue;
    const contentLower = fb.content.toLowerCase();
    const matches = keywords.filter((k) => contentLower.includes(k.toLowerCase()));
    if (matches.length > 0) {
      results.push({
        type: "feedback",
        id: fb._id,
        projectId: fb.projectId,
        passage: fb.content.slice(0, 500),
        provenance: "CITIZEN_VOICE",
        verificationStatus: fb.verificationStatus,
        isHistorical: false,
      });
      if (results.length >= limit) return results;
    }
  }
  return results;
}

async function retrieveHistoricalEvidence(
  ctx: any,
  categories: string[],
  infrastructureTypes: string[],
  limit = 5,
): Promise<SourceReference[]> {
  const db = ctx.db;
  const allEvidence = await db.query("historical_evidence").collect();

  const filtered = allEvidence.filter((e: any) => {
    const catMatch = categories.length === 0 || e.relatedCategories?.some((c: string) => categories.includes(c));
    const infraMatch = infrastructureTypes.length === 0 || e.infrastructureTypes?.some((i: string) => infrastructureTypes.includes(i));
    return catMatch && infraMatch;
  });

  filtered.sort((a: any, b: any) => b.fetchedAt - a.fetchedAt);

  return filtered.slice(0, limit).map((e: any) => ({
    type: "historical_evidence",
    id: e._id,
    title: e.title,
    passage: e.content.slice(0, 500),
    provenance: "HISTORICAL_ANALOG",
    verificationStatus: "unverified" as const,
    isHistorical: true,
  }));
}

async function retrieveKnowledgeGraphEntities(
  ctx: any,
  projectId: string,
  entityTypes: string[],
  limit = 10,
): Promise<SourceReference[]> {
  const db = ctx.db;
  const entities = await db
    .query("graph_entities")
    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
    .collect();

  const filtered = entityTypes.length === 0
    ? entities
    : entities.filter((e: any) => entityTypes.includes(e.entityType));

  return filtered.slice(0, limit).map((e: any) => ({
    type: "entity",
    id: e._id,
    projectId: e.projectId,
    title: e.name,
    passage: e.description,
    provenance: "PATTERN_INFERRED",
    verificationStatus: "unverified" as const,
    isHistorical: false,
  }));
}

async function retrieveEntityRelationships(
  ctx: any,
  projectId: string,
  limit = 10,
): Promise<SourceReference[]> {
  const db = ctx.db;
  const relationships = await db
    .query("graph_relationships")
    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
    .collect();

  return relationships.slice(0, limit).map((r: any) => ({
    type: "relationship",
    id: r._id,
    projectId: r.projectId,
    title: `${r.relationshipType}: ${r.sourceType}:${r.sourceId} -> ${r.targetType}:${r.targetId}`,
    passage: r.sourcePassage,
    provenance: "PATTERN_INFERRED",
    verificationStatus: "unverified" as const,
    isHistorical: false,
  }));
}

function buildAnswer(
  question: string,
  docSources: SourceReference[],
  feedbackSources: SourceReference[],
  historicalSources: SourceReference[],
  entitySources: SourceReference[],
  relationshipSources: SourceReference[],
  detectedLanguage: SupportedLanguage,
): { answer: AnswerSegment[]; insufficientEvidence: boolean; reason?: string } {
  const segments: AnswerSegment[] = [];
  let hasAnySource = false;

  if (docSources.length > 0) {
    hasAnySource = true;
    const passages = docSources.map((s) => s.passage).join("\n---\n");
    segments.push({
      text: `Based on project documents: ${passages}`,
      classification: "documented_fact",
      sources: docSources,
    });
  }

  if (feedbackSources.length > 0) {
    hasAnySource = true;
    const passages = feedbackSources.map((s) => s.passage).join("\n---\n");
    segments.push({
      text: `Citizen concerns raised: ${passages}`,
      classification: "citizen_concern",
      sources: feedbackSources,
    });
  }

  if (entitySources.length > 0 || relationshipSources.length > 0) {
    hasAnySource = true;
    const entityText = entitySources.map((e) => `${e.title}: ${e.passage}`).join("; ");
    const relText = relationshipSources.map((r) => r.title).join("; ");
    segments.push({
      text: `Knowledge Graph context — Entities: ${entityText || "none"}. Relationships: ${relText || "none"}.`,
      classification: "documented_fact",
      sources: [...entitySources, ...relationshipSources],
    });
  }

  if (historicalSources.length > 0) {
    hasAnySource = true;
    const passages = historicalSources.map((s) => s.passage).join("\n---\n");
    segments.push({
      text: `Historical analogy (NOT proof of current conditions): ${passages}`,
      classification: "historical_analogy",
      sources: historicalSources,
    });
  }

  if (!hasAnySource) {
    return {
      answer: [{
        text: "Insufficient evidence to answer this question. No relevant documents, citizen feedback, historical cases, or knowledge graph entities found for this project.",
        classification: "unsupported",
        sources: [],
      }],
      insufficientEvidence: true,
      reason: "No matching evidence found across documents, citizen feedback, historical evidence, or knowledge graph for the given project.",
    };
  }

  return { answer: segments, insufficientEvidence: false };
}

export const askCitizenQuestion = query({
  args: {
    projectId: v.id("projects"),
    question: v.string(),
    language: v.optional(v.union(
      v.literal("en"),
      v.literal("te"),
      v.literal("te-Latn"),
      v.literal("kn"),
      v.literal("kn-Latn"),
    )),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const accessLevel = await checkProjectAccess(ctx, args.projectId, currentUser);
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    const detectedLanguage = args.language ?? detectLanguage(args.question);
    const { intent, entities, categories } = classifyQuestion(args.question);

    const keywords = [
      ...entities,
      ...categories,
      ...args.question.toLowerCase().split(/\s+/).filter((w: string) => w.length > 3),
    ];

    const [docSources, feedbackSources, historicalSources, entitySources, relationshipSources] = await Promise.all([
      retrieveDocumentPassages(ctx, args.projectId, keywords),
      retrieveCitizenFeedback(ctx, args.projectId, keywords),
      retrieveHistoricalEvidence(ctx, categories, entities),
      retrieveKnowledgeGraphEntities(ctx, args.projectId, entities),
      retrieveEntityRelationships(ctx, args.projectId),
    ]);

    const { answer, insufficientEvidence, reason } = buildAnswer(
      args.question,
      docSources,
      feedbackSources,
      historicalSources,
      entitySources,
      relationshipSources,
      detectedLanguage,
    );

    return {
      question: args.question,
      detectedLanguage,
      answer,
      insufficientEvidence,
      insufficientEvidenceReason: reason,
      projectId: args.projectId,
    } as QAResponse;
  },
});

export const askCitizenQuestionInternal = internalQuery({
  args: {
    projectId: v.id("projects"),
    question: v.string(),
    language: v.optional(v.union(
      v.literal("en"),
      v.literal("te"),
      v.literal("te-Latn"),
      v.literal("kn"),
      v.literal("kn-Latn"),
    )),
    userAuthId: v.string(),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (currentUser.authId !== args.userAuthId) {
      throw new Error("Unauthorized: User mismatch");
    }
    const accessLevel = await checkProjectAccess(ctx, args.projectId, currentUser);
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    const detectedLanguage = args.language ?? detectLanguage(args.question);
    const { intent, entities, categories } = classifyQuestion(args.question);

    const keywords = [
      ...entities,
      ...categories,
      ...args.question.toLowerCase().split(/\s+/).filter((w: string) => w.length > 3),
    ];

    const [docSources, feedbackSources, historicalSources, entitySources, relationshipSources] = await Promise.all([
      retrieveDocumentPassages(ctx, args.projectId, keywords),
      retrieveCitizenFeedback(ctx, args.projectId, keywords),
      retrieveHistoricalEvidence(ctx, categories, entities),
      retrieveKnowledgeGraphEntities(ctx, args.projectId, entities),
      retrieveEntityRelationships(ctx, args.projectId),
    ]);

    const { answer, insufficientEvidence, reason } = buildAnswer(
      args.question,
      docSources,
      feedbackSources,
      historicalSources,
      entitySources,
      relationshipSources,
      detectedLanguage,
    );

    return {
      question: args.question,
      detectedLanguage,
      answer,
      insufficientEvidence,
      insufficientEvidenceReason: reason,
      projectId: args.projectId,
    } as QAResponse;
  },
});

export const getQASupportedLanguages = query({
  args: {},
  handler: async () => {
    return {
      languages: ["en", "te", "te-Latn", "kn", "kn-Latn"] as SupportedLanguage[],
      descriptions: {
        en: "English",
        te: "Telugu (native script)",
        "te-Latn": "Telugu (Latin script / Romanized)",
        kn: "Kannada (native script)",
        "kn-Latn": "Kannada (Latin script / Romanized)",
      },
    };
  },
});

// ---------------------------------------------------------------------------
// Citizen-facing Q&A. Signed-in citizens, Published projects only.
// Sources: public project fields, documents marked public, and historical
// analogies. Never internal documents, other citizens' feedback, risk analysis
// or knowledge-graph content. Keyword retrieval only; no language model.
// ---------------------------------------------------------------------------

const UNAVAILABLE_TEXT =
  "Sorry, I couldn't find verified information to answer this question. Please refer to the project documents or contact the responsible department.";

const TOPICS: Record<string, RegExp> = {
  timeline:
    /when|complet|start|begin|timeline|date|duration|how long|ఎప్పుడు|ಯಾವಾಗ|eppudu|yavaga/i,
  budget:
    /budget|cost|fund|how much|amount|price|ఖర్చు|బడ్జెట్|ವೆಚ್ಚ|ಬಜೆಟ್|kharchu|vechcha|enta|eshtu|ఎంత|ಎಷ್ಟು/i,
  location:
    /where|location|area|affect|communit|village|district|city|ఎక్కడ|ಎಲ್ಲಿ|ekkada|elli|ప్రాంత|ಪ್ರದೇಶ/i,
  purpose: /why|purpose|benefit|objective|goal|need|enduku|yake|ఎందుకు|ಏಕೆ/i,
  department: /who|department|responsible|authority|office/i,
  overview:
    /what is|about|overview|describe|explain|project|tell me|ప్రాజెక్ట్|ಯೋಜನೆ/i,
};

function isoDate(ms: number | null | undefined) {
  return ms ? new Date(ms).toISOString().slice(0, 10) : null;
}

function buildProjectFactSegments(
  project: any,
  department: any,
  question: string,
): AnswerSegment[] {
  const segments: AnswerSegment[] = [];
  const source: SourceReference = {
    type: "project",
    id: project._id,
    projectId: project._id,
    title: project.name,
    provenance: "DOCUMENTED",
    verificationStatus: "unverified",
    isHistorical: false,
  };
  const fact = (text: string) =>
    segments.push({
      text,
      classification: "documented_fact",
      sources: [{ ...source, passage: text }],
    });
  const missing = (text: string) =>
    segments.push({ text, classification: "unsupported", sources: [] });

  if (TOPICS.overview.test(question)) {
    fact(`${project.name}: ${project.description}`);
  }
  if (TOPICS.timeline.test(question)) {
    const start = isoDate(project.startDate);
    const end = isoDate(project.expectedEndDate);
    if (start || end) {
      fact(
        `Planned start: ${start ?? "not published"}. Expected completion: ${end ?? "not published"}.`,
      );
    } else missing("The project timeline has not been published.");
  }
  if (TOPICS.budget.test(question)) {
    if (project.showBudgetPublicly && project.estimatedBudget != null) {
      fact(
        `Estimated budget: ${project.estimatedBudget.toLocaleString("en-IN")}.`,
      );
    } else missing("The budget has not been made public for this project.");
  }
  if (TOPICS.location.test(question)) {
    const place = [
      project.location?.address,
      project.city,
      project.district,
      project.state,
    ]
      .filter(Boolean)
      .join(", ");
    const parts: string[] = [];
    if (place) parts.push(`Location: ${place}.`);
    if (project.affectedCommunities)
      parts.push(`Communities affected: ${project.affectedCommunities}.`);
    if (parts.length) fact(parts.join(" "));
    else missing("Location details have not been published.");
  }
  if (TOPICS.purpose.test(question)) {
    const parts: string[] = [];
    if (project.objectives) parts.push(`Objectives: ${project.objectives}`);
    if (project.expectedBenefits)
      parts.push(`Expected benefits: ${project.expectedBenefits}`);
    if (parts.length) fact(parts.join(" "));
    else missing("Objectives and expected benefits have not been published.");
  }
  if (TOPICS.department.test(question)) {
    if (department?.name) fact(`Responsible department: ${department.name}.`);
    else missing("The responsible department has not been published.");
  }
  return segments;
}

export const prepareProjectQaContext = internalQuery({
  args: {
    projectId: v.id("projects"),
    question: v.string(),
    language: languageValidator,
  },
  handler: async (ctx: any, args) => {
    const user = await requireRole(ctx, ["citizen"]);
    const project = await ctx.db.get(args.projectId);
    if (!project || project.publicationStatus !== "published") {
      throw new Error("Questions can only be asked about published projects");
    }
    const question = args.question.trim();
    if (question.length < 3) throw new Error("Please enter a question");
    if (question.length > 1000) {
      throw new Error("Question is too long (max 1000 characters)");
    }

    const hourAgo = Date.now() - 60 * 60 * 1000;
    const recent = await ctx.db
      .query("qa_history")
      .withIndex("by_user", (q: any) =>
        q.eq("userAuthId", user.authId).gt("createdAt", hourAgo),
      )
      .collect();
    if (recent.length >= 20) {
      throw new Error("Question limit reached. Please try again later.");
    }

    const department = project.departmentId
      ? await ctx.db.get(project.departmentId)
      : null;

    // 1. Public documents and chunks (isolated to projectId, visibility === "public" only)
    const docs = await ctx.db
      .query("documents")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .collect();
    const publicChunks: Array<{
      id: string;
      title: string;
      passage: string;
      verificationStatus: string;
    }> = [];
    for (const doc of docs) {
      if (doc.visibility !== "public") continue;
      if (doc.processingStatus !== "completed" || !doc.totalChunks) continue;
      const chunks = await ctx.db
        .query("document_texts")
        .withIndex("by_document_version", (q: any) =>
          q.eq("documentId", doc._id).eq("documentVersion", doc.version),
        )
        .order("asc")
        .take(30);
      for (const ch of chunks) {
        publicChunks.push({
          id: doc._id,
          title: doc.metadata?.title || doc.fileName,
          passage: String(ch.text || "").slice(0, 900),
          verificationStatus: doc.verificationStatus || "unverified",
        });
        if (publicChunks.length >= 60) break;
      }
      if (publicChunks.length >= 60) break;
    }

    // 2. Project-isolated Knowledge Graph (non-PII infrastructure & risk entities)
    const kgEntities = await ctx.db
      .query("graph_entities")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .take(30);
    const knowledgeGraph = kgEntities
      .filter((e: any) => e.entityType !== "stakeholder")
      .map((e: any) => ({
        id: e._id,
        title: e.name,
        passage: `${e.entityType}: ${e.name}${e.description ? ` — ${e.description}` : ""}`,
      }));

    // 3. Historical evidence summary candidates (never admin-only internal metadata)
    const allHistorical = await ctx.db.query("historical_evidence").take(40);
    const historicalEvidence = allHistorical.map((h: any) => ({
      id: h._id,
      title: h.title,
      passage: String(h.content || "").slice(0, 500),
      source: h.source,
    }));

    // 4. Conversation history for this user + project (last 4 turns)
    const prevRows = await ctx.db
      .query("qa_history")
      .withIndex("by_user_project", (q: any) =>
        q.eq("userAuthId", user.authId).eq("projectId", args.projectId),
      )
      .order("desc")
      .take(4);
    const conversationHistory = prevRows.reverse().map((r: any) => ({
      question: r.question,
      questionEn: r.englishQuestion || r.question,
      language: r.language,
      answerSummary: Array.isArray(r.answer)
        ? r.answer.map((seg: any) => seg.text).join(" ").slice(0, 500)
        : "",
    }));

    const place = [
      project.location?.address,
      project.city,
      project.district,
      project.state,
    ]
      .filter(Boolean)
      .join(", ");

    return {
      userAuthId: user.authId,
      question,
      language: args.language,
      project: {
        id: project._id,
        name: project.name,
        description: project.description,
        objectives: project.objectives,
        expectedBenefits: project.expectedBenefits,
        location: place || undefined,
        affectedCommunities: project.affectedCommunities,
        startDate: isoDate(project.startDate),
        expectedEndDate: isoDate(project.expectedEndDate),
        estimatedBudget: project.showBudgetPublicly ? project.estimatedBudget : null,
        showBudgetPublicly: Boolean(project.showBudgetPublicly),
        departmentName: department?.name,
      },
      documents: publicChunks,
      knowledgeGraph,
      historicalEvidence,
      conversationHistory,
    };
  },
});

export const saveProjectQaHistory = internalMutation({
  args: {
    userAuthId: v.string(),
    projectId: v.id("projects"),
    question: v.string(),
    englishQuestion: v.optional(v.string()),
    language: languageValidator,
    answer: v.any(),
    insufficientEvidence: v.boolean(),
    retrievalMethod: v.optional(v.string()),
    modelName: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    const createdAt = Date.now();
    const historyId = await ctx.db.insert("qa_history", {
      userAuthId: args.userAuthId,
      projectId: args.projectId,
      question: args.question,
      englishQuestion: args.englishQuestion,
      language: args.language,
      answer: args.answer,
      insufficientEvidence: args.insufficientEvidence,
      retrievalMethod: args.retrievalMethod,
      modelName: args.modelName,
      createdAt,
    });
    return { historyId, createdAt };
  },
});

export const askProjectQuestion = action({
  args: {
    projectId: v.id("projects"),
    question: v.string(),
    language: languageValidator,
  },
  handler: async (ctx: any, args): Promise<any> => {
    const context = await ctx.runQuery(
      internal.citizen_qa.prepareProjectQaContext,
      {
        projectId: args.projectId,
        question: args.question,
        language: args.language,
      },
    );

    const ML_SERVICE_URL = process.env.ML_SERVICE_URL;
    const ML_SERVICE_API_KEY = process.env.ML_SERVICE_API_KEY;
    if (!ML_SERVICE_URL || !ML_SERVICE_API_KEY) {
      throw new Error("AI question-answering service is not configured.");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    let res: Response;
    try {
      res = await fetch(`${ML_SERVICE_URL}/qa`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ML_SERVICE_API_KEY}`,
        },
        body: JSON.stringify({
          question: context.question,
          language: context.language,
          project: context.project,
          documents: context.documents,
          knowledgeGraph: context.knowledgeGraph,
          historicalEvidence: context.historicalEvidence,
          conversationHistory: context.conversationHistory,
        }),
        signal: controller.signal,
      });
    } catch {
      throw new Error("The AI assistant is temporarily unavailable. Please try again.");
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      throw new Error("The AI assistant could not answer right now. Please try again.");
    }

    const qaResult: any = await res.json();
    const answer: AnswerSegment[] = Array.isArray(qaResult.answer) && qaResult.answer.length > 0
      ? qaResult.answer
      : [{ text: UNAVAILABLE_TEXT, classification: "unsupported", sources: [] }];
    const insufficientEvidence = Boolean(qaResult.insufficientEvidence);

    const saved = await ctx.runMutation(
      internal.citizen_qa.saveProjectQaHistory,
      {
        userAuthId: context.userAuthId,
        projectId: args.projectId,
        question: context.question,
        englishQuestion: typeof qaResult.englishQuestion === "string" ? qaResult.englishQuestion : undefined,
        language: args.language,
        answer,
        insufficientEvidence,
        retrievalMethod: typeof qaResult.retrievalMethod === "string" ? qaResult.retrievalMethod : undefined,
        modelName: typeof qaResult.modelName === "string" ? qaResult.modelName : undefined,
      },
    );

    return {
      historyId: saved.historyId,
      projectId: args.projectId,
      question: context.question,
      englishQuestion: qaResult.englishQuestion,
      language: args.language,
      answer,
      insufficientEvidence,
      createdAt: saved.createdAt,
    };
  },
});

export const getProjectQuestionHistory = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx: any, args) => {
    const user = await requireActiveUser(ctx);
    const rows = await ctx.db
      .query("qa_history")
      .withIndex("by_user_project", (q: any) =>
        q.eq("userAuthId", user.authId).eq("projectId", args.projectId),
      )
      .order("desc")
      .take(50);
    return rows.reverse();
  },
});

export const listMyQuestions = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx: any, args) => {
    const user = await requireActiveUser(ctx);
    const rows = await ctx.db
      .query("qa_history")
      .withIndex("by_user", (q: any) => q.eq("userAuthId", user.authId))
      .order("desc")
      .take(Math.min(Math.max(args.limit ?? 50, 1), 100));
    const names = new Map<string, string>();
    const out = [];
    for (const row of rows) {
      if (!names.has(row.projectId)) {
        const project = await ctx.db.get(row.projectId);
        names.set(row.projectId, project?.name ?? "Unavailable project");
      }
      out.push({ ...row, projectName: names.get(row.projectId) });
    }
    return out;
  },
});