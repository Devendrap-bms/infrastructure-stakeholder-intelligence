import type { AppLanguage } from "@/components/app/language-provider";
import type { CitizenCategory, FeedbackStatus } from "@/lib/domain";
import type { Id } from "../../convex/_generated/dataModel";

// Typed views of backend responses. Several Convex queries are declared with
// untyped contexts, so the frontend states the shapes it relies on here.

export type PublicProject = {
  _id: Id<"projects">;
  name: string;
  description: string;
  location: { lat: number; lng: number; address?: string };
  startDate: number;
  expectedEndDate: number | null;
  status: "planning" | "active" | "completed" | "cancelled";
  publicationStatus: "published";
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
  category: string | null;
  projectType: string | null;
  objectives: string | null;
  expectedBenefits: string | null;
  affectedCommunities: string | null;
  state: string | null;
  district: string | null;
  city: string | null;
  departmentName: string | null;
  estimatedBudget: number | null;
};

export type MyFeedback = {
  _id: Id<"citizen_feedback">;
  projectId: Id<"projects">;
  projectName: string;
  content: string;
  language: AppLanguage;
  submittedAt: number;
  citizenCategory?: CitizenCategory;
  resolutionStatus?: "addressed" | "closed";
  citizenStatus: FeedbackStatus;
};

export type PublicDocument = {
  _id: Id<"documents">;
  fileName: string;
  documentType: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: number;
};

export type PublicFeedbackSummary = {
  total: number;
  byCategory: Record<string, number>;
} | null;

export type QaSource = {
  type: string;
  id: string;
  title: string;
  passage?: string;
  provenance: string;
  isHistorical: boolean;
};

export type QaSegment = {
  text: string;
  classification:
    | "documented_fact"
    | "citizen_concern"
    | "historical_analogy"
    | "unsupported";
  sources: QaSource[];
};

export type QaEntry = {
  _id?: Id<"qa_history">;
  projectId: Id<"projects">;
  projectName?: string;
  question: string;
  language: AppLanguage;
  answer: QaSegment[];
  insufficientEvidence: boolean;
  createdAt: number;
};

export type PasswordResetRow = {
  _id: Id<"password_reset_requests">;
  email: string;
  requestedAt: number;
  expiresAt: number;
  deliveredAt: number | null;
  status: "pending" | "delivered" | "expired";
};