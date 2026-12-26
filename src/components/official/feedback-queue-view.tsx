"use client";

import { useQuery } from "convex/react";
import { Inbox } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { LabeledSelect } from "@/components/app/labeled-select";
import { EmptyState, ListSkeleton, Notice } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { classifierLabel, ReviewBadge } from "@/components/official/badges";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/convex-client";
import { categoryLabel, formatDate, LANGUAGE_NAMES } from "@/lib/domain";
import type { QueueItem } from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";

type Filter = "needs_review" | "unclassified" | "flagged" | "all";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "needs_review", label: "Needs review" },
  { value: "unclassified", label: "Unclassified" },
  { value: "flagged", label: "Flagged" },
  { value: "all", label: "All feedback" },
];

export function FeedbackQueueView({
  mode,
}: {
  mode: "feedback" | "classification";
}) {
  const { role, base } = useOfficialRole();
  const [filter, setFilter] = useState<Filter>(
    mode === "classification"
      ? "unclassified"
      : role === "analyst"
        ? "needs_review"
        : "all",
  );
  const rows = useQuery(api.officials.listFeedbackQueue, { filter }) as
    | QueueItem[]
    | undefined;

  const title =
    mode === "classification"
      ? "Classification review"
      : role === "analyst"
        ? "Feedback review"
        : "Feedback";
  const description =
    mode === "classification"
      ? "Feedback that has not been grouped by topic, or where the grouping is uncertain. Confirm or correct it."
      : "Citizen feedback on the projects you can access. Citizens appear under pseudonyms.";

  return (
    <div className="flex flex-col gap-4">
      <SheetHeader
        title={title}
        description={description}
        meta={[{ label: "Showing", value: rows?.length ?? "…" }]}
      />
      <div className="grid gap-3 sm:grid-cols-[16rem_1fr] sm:items-center">
        <LabeledSelect
          value={filter}
          onValueChange={(v) => setFilter(v as Filter)}
          options={FILTERS}
        />
        <p className="text-xs text-muted-foreground">
          Grouping by topic uses keyword rules unless a trained model is
          deployed. Each item states which was used.
        </p>
      </div>

      {rows === undefined ? (
        <ListSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="Nothing here"
          description="No feedback matches this view right now."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r._id}>
              <Link
                href={`${base}/feedback/${r._id}`}
                className="flex flex-col gap-2 rounded-md border border-border bg-card p-4 transition-colors hover:border-primary/50"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{r.projectName}</span>
                  <ReviewBadge status={r.humanReviewStatus} />
                  <Badge variant="secondary">
                    {classifierLabel(r.category)}
                    {r.confidence != null
                      ? ` · ${Math.round(r.confidence * 100)}%`
                      : ""}
                  </Badge>
                  {r.resolutionStatus ? (
                    <Badge variant="outline">
                      {r.resolutionStatus === "closed" ? "Closed" : "Addressed"}
                    </Badge>
                  ) : null}
                </div>
                <p className="line-clamp-3 text-sm" lang={r.language}>
                  {r.snippet}
                </p>
                <p className="text-xs text-muted-foreground">
                  {r.citizenAlias} · {formatDate(r.submittedAt)} ·{" "}
                  {LANGUAGE_NAMES[r.language]} · Citizen chose:{" "}
                  {categoryLabel(r.citizenCategory)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {rows && rows.length >= 100 ? (
        <Notice>
          Showing the 100 most recent items. Narrow the filter to see others.
        </Notice>
      ) : null}
    </div>
  );
}