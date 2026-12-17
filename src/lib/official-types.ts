import type { AppLanguage } from "@/components/app/language-provider";
import type { CitizenCategory } from "@/lib/domain";
import type { Id } from "../../convex/_generated/dataModel";

export type PublicationStatus =
  | "draft"
  | "planned"
  | "published"
  | "unpublished";
export type Lifecycle = "planning" | "active" | "completed" | "cancelled";

export type OfficialProject = {
  _id: Id<"projects">;
  name: string;
  description: string;
  location: { lat: number; lng: number; address?: string };
  startDate: number;
  expectedEndDate: number | null;
  status: Lifecycle;
  publicationStatus: PublicationStatus;
  ownerId: string;
  departmentId?: Id<"departments">;
  createdAt: number;
  updatedAt: number;
  publishedAt?: number;
  category?: string;
  projectType?: string;
  objectives?: string;
  estimatedBudget?: number;
  showBudgetPublicly?: boolean;
  expectedBenefits?: string;
  affectedCommunities?: string;
  stakeholders?: string;
  state?: string;
  district?: string;
  city?: string;
  isMember?: boolean;
  isOwner?: boolean;
  memberRole?: "owner" | "editor" | "viewer" | null;
};

export type ProcessingStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export type ProjectDocument = {
  _id: Id<"documents">;
  fileName: string;
  documentType: string;
  fileSize: number;
  mimeType: string;
  version: number;
  uploadStatus: string;
  processingStatus: ProcessingStatus;
  visibility?: "public" | "internal";
  uploadedAt: number;
};

export type OfficialOverview = {
  projects: {
    total: number;
    draft: number;
    planned: number;
    published: number;
    unpublished: number;
  };
  lifecycle: Record<Lifecycle, number>;
  feedback: {
    total: number;
    awaitingReview: number;
    unclassified: number;
    flagged: number;
    last7Days: number;
  };
  failedDocuments: number;
  attention: {
    projectId: Id<"projects">;
    name: string;
    kind: string;
    reason: string;
  }[];
  recentActivity: {
    _id: string;
    action: string;
    summary: string;
    projectId: Id<"projects">;
    projectName: string;
    createdAt: number;
  }[];
};

export type QueueItem = {
  _id: Id<"citizen_feedback">;
  projectId: Id<"projects">;
  projectName: string;
  snippet: string;
  language: AppLanguage;
  submittedAt: number;
  category: string | null;
  confidence: number | null;
  classificationStatus: ProcessingStatus;
  humanReviewStatus: "pending" | "reviewed" | "flagged";
  resolutionStatus: "addressed" | "closed" | null;
  citizenCategory: CitizenCategory | null;
  citizenAlias: string;
};

export type OfficialFeedback = {
  _id: Id<"citizen_feedback">;
  projectId: Id<"projects">;
  content: string;
  language: AppLanguage;
  detectedLanguage?: AppLanguage;
  submittedAt: number;
  citizenAlias: string;
  citizenCategory?: CitizenCategory;
  category?: string;
  confidence?: number;
  classificationStatus: ProcessingStatus;
  processingStatus: ProcessingStatus;
  processingError?: string;
  humanReviewStatus: "pending" | "reviewed" | "flagged";
  resolutionStatus?: "addressed" | "closed";
  entities?: {
    locations?: string[];
    stakeholders?: string[];
    infrastructureTypes?: string[];
    dates?: string[];
  };
  reviewHistory: {
    reviewedBy: string;
    reviewedAt: number;
    status: string;
    notes?: string;
  }[];
};

export type RiskRow = {
  _id: string;
  title: string;
  description: string;
  category: string;
  riskLevel: "low" | "medium" | "high" | "critical" | "INSUFFICIENT_DATA";
  status: string;
  inherentRiskScore: number | null;
};

export type PriorityComponent = {
  score: number;
  label: string;
  explanation: string;
  dataPoints: string[];
  isInferred: boolean;
  missingData: boolean;
};

export type ProjectPriority = {
  projectId: Id<"projects">;
  projectName: string;
  projectStatus: string;
  overallScore: number;
  rank: number;
  components: Record<string, PriorityComponent>;
  recommendation: string;
  explanation: string;
};

export type AppUserRow = {
  _id: Id<"user">;
  authId: string;
  name: string;
  email: string;
  role:
    | "admin"
    | "department_admin"
    | "project_manager"
    | "analyst"
    | "citizen";
  verificationStatus: "unverified" | "verified";
  isBlocked: boolean;
  registrationCompleted: boolean;
  requestedRole?: "project_manager" | "department_admin" | "analyst";
  departmentId?: Id<"departments">;
  createdAt: number;
};

export type DepartmentRow = {
  _id: Id<"departments">;
  name: string;
  description: string;
  code: string;
  isActive: boolean;
};

export type AuditRow = {
  _id: string;
  actorName: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: number;
};