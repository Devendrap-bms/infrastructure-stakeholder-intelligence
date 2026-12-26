import { Badge } from "@/components/ui/badge";
import type {
  Lifecycle,
  ProcessingStatus,
  PublicationStatus,
} from "@/lib/official-types";
import { cn } from "@/lib/utils";

const PUBLICATION: Record<
  PublicationStatus,
  { label: string; className: string }
> = {
  draft: { label: "Draft", className: "border-border text-muted-foreground" },
  planned: { label: "Planned", className: "border-primary/50 text-primary" },
  published: {
    label: "Published",
    className: "border-verified/50 bg-verified/10 text-verified",
  },
  unpublished: {
    label: "Unpublished",
    className: "border-dashed border-border text-muted-foreground",
  },
};

export function PublicationBadge({ status }: { status: PublicationStatus }) {
  const meta = PUBLICATION[status];
  return (
    <Badge variant="outline" className={cn("font-medium", meta.className)}>
      {meta.label}
    </Badge>
  );
}

const LIFECYCLE: Record<Lifecycle, string> = {
  planning: "In planning",
  active: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const lifecycleLabel = (status: Lifecycle) => LIFECYCLE[status];

export function LifecycleBadge({ status }: { status: Lifecycle }) {
  return <Badge variant="secondary">{LIFECYCLE[status]}</Badge>;
}

const PROCESSING: Record<ProcessingStatus, string> = {
  pending: "Waiting",
  processing: "Processing",
  completed: "Ready",
  failed: "Failed",
};

export function ProcessingBadge({ status }: { status: ProcessingStatus }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        status === "failed" && "border-destructive/50 text-destructive",
        status === "completed" && "border-verified/50 text-verified",
      )}
    >
      {PROCESSING[status]}
    </Badge>
  );
}

const REVIEW = {
  pending: {
    label: "Needs review",
    className: "border-primary/50 text-primary",
  },
  reviewed: {
    label: "Reviewed",
    className: "border-verified/50 text-verified",
  },
  flagged: {
    label: "Flagged",
    className: "border-risk-high/50 text-risk-high",
  },
} as const;

export function ReviewBadge({ status }: { status: keyof typeof REVIEW }) {
  return (
    <Badge variant="outline" className={REVIEW[status].className}>
      {REVIEW[status].label}
    </Badge>
  );
}

const CLASSIFIER_LABELS: Record<string, string> = {
  environmental: "Environmental",
  social: "Social",
  technical: "Technical",
  financial: "Financial",
  legal: "Legal",
  unclassified: "Unclassified",
};

export function classifierLabel(category: string | null | undefined): string {
  return category
    ? (CLASSIFIER_LABELS[category] ?? category)
    : "Not classified yet";
}