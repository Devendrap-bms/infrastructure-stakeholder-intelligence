import type { AppLanguage } from "@/components/app/language-provider";

export const INDIAN_STATES: string[] = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
];

export const PROJECT_CATEGORIES = [
  "Roads and highways",
  "Bridges and flyovers",
  "Metro and rail",
  "Water supply",
  "Sanitation and drainage",
  "Power and energy",
  "Irrigation and dams",
  "Urban development",
  "Public buildings",
  "Ports and airports",
  "Other",
];

export const PROJECT_TYPES = [
  "New construction",
  "Expansion or widening",
  "Rehabilitation",
  "Maintenance and upgrade",
];

export type CitizenCategory =
  | "environmental"
  | "land_acquisition"
  | "traffic_transport"
  | "public_safety"
  | "water_drainage"
  | "noise_pollution"
  | "employment_livelihood"
  | "infrastructure_quality"
  | "community_impact"
  | "other";

export const CITIZEN_CATEGORIES: { value: CitizenCategory; label: string }[] = [
  { value: "environmental", label: "Environmental concerns" },
  { value: "land_acquisition", label: "Land acquisition" },
  { value: "traffic_transport", label: "Traffic and transportation" },
  { value: "public_safety", label: "Public safety" },
  { value: "water_drainage", label: "Water and drainage" },
  { value: "noise_pollution", label: "Noise and pollution" },
  { value: "employment_livelihood", label: "Employment and livelihood" },
  { value: "infrastructure_quality", label: "Infrastructure quality" },
  { value: "community_impact", label: "Community impact" },
  { value: "other", label: "Other" },
];

export function categoryLabel(value: string | undefined | null): string {
  if (!value || value === "uncategorised") return "No category chosen";
  return CITIZEN_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

export type FeedbackStatus =
  | "submitted"
  | "under_review"
  | "classified"
  | "reviewed"
  | "addressed"
  | "closed";

/** The six steps shown to citizens, in order. */
export const FEEDBACK_STEPS: {
  value: FeedbackStatus;
  label: string;
  description: string;
}[] = [
  {
    value: "submitted",
    label: "Submitted",
    description: "We received your feedback.",
  },
  {
    value: "under_review",
    label: "Under review",
    description: "It is being processed or checked.",
  },
  {
    value: "classified",
    label: "Classified",
    description: "It has been grouped by topic using keyword rules.",
  },
  {
    value: "reviewed",
    label: "Reviewed",
    description: "An analyst has reviewed it.",
  },
  {
    value: "addressed",
    label: "Addressed",
    description: "Officials have marked the concern as addressed.",
  },
  {
    value: "closed",
    label: "Closed",
    description: "This feedback has been closed.",
  },
];

export function feedbackStepIndex(status: string): number {
  const index = FEEDBACK_STEPS.findIndex((step) => step.value === status);
  return index < 0 ? 0 : index;
}

export function feedbackStatusLabel(status: string): string {
  return (
    FEEDBACK_STEPS.find((step) => step.value === status)?.label ?? "Submitted"
  );
}

export const LANGUAGE_NAMES: Record<AppLanguage, string> = {
  en: "English",
  te: "Telugu (native script)",
  "te-Latn": "Telugu (Roman letters)",
  kn: "Kannada (native script)",
  "kn-Latn": "Kannada (Roman letters)",
};

export const LANGUAGE_SELECT_OPTIONS = (
  Object.entries(LANGUAGE_NAMES) as [AppLanguage, string][]
).map(([value, label]) => ({ value, label }));

export function isAppLanguage(value: unknown): value is AppLanguage {
  return typeof value === "string" && value in LANGUAGE_NAMES;
}

export function formatDate(ms: number | null | undefined): string {
  if (!ms) return "Not published";
  return new Date(ms).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatRupees(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function placeLine(parts: (string | null | undefined)[]): string {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const part of parts) {
    if (typeof part !== "string") continue;
    const trimmed = part.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (seen.has(lower)) continue;
    if (unique.some((existing) => existing.toLowerCase().includes(lower))) {
      continue;
    }
    seen.add(lower);
    unique.push(trimmed);
  }
  return unique.join(", ");
}

/** Only same-site relative paths are allowed as post-login destinations. */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next) return null;
  if (!next.startsWith("/") || next.startsWith("//")) return null;
  if (next.startsWith("/auth/")) return null;
  return next;
}

/** Where signup remembers the access a visitor asked for, until their profile is completed. */
export const REQUESTED_ROLE_KEY = "isi.requestedRole";

export const SIGNUP_ROLE_OPTIONS = [
  { value: "citizen", label: "Citizen (no approval needed)" },
  { value: "project_manager", label: "Project manager (needs approval)" },
  { value: "department_admin", label: "Department admin (needs approval)" },
  { value: "analyst", label: "Analyst (needs approval)" },
];