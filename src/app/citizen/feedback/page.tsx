"use client";

import { useQuery } from "convex/react";
import { MessageSquare } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { LabeledSelect } from "@/components/app/labeled-select";
import { EmptyState, ListSkeleton } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/convex-client";
import {
  categoryLabel,
  FEEDBACK_STEPS,
  feedbackStatusLabel,
  formatDate,
  LANGUAGE_NAMES,
} from "@/lib/domain";
import type { MyFeedback } from "@/lib/types";

const ALL = "all";
const STATUS_OPTIONS = [
  { value: ALL, label: "All statuses" },
  ...FEEDBACK_STEPS.map((s) => ({ value: s.value as string, label: s.label })),
];

export default function MyFeedbackPage() {
  const feedback = useQuery(api.citizen_feedback.listMyFeedback, {}) as
    | MyFeedback[]
    | undefined;
  const [status, setStatus] = useState(ALL);
  const shown = useMemo(
    () =>
      (feedback ?? []).filter(
        (f) => status === ALL || f.citizenStatus === status,
      ),
    [feedback, status],
  );

  return (
    <div className="mx-auto flex max-w-4xl flex-col">
      <SheetHeader
        title="My feedback"
        description="Everything you have shared, and where it stands."
        meta={[{ label: "Total", value: feedback?.length ?? "…" }]}
        actions={
          <Link
            href="/citizen/explore"
            className={buttonVariants({ variant: "outline" })}
          >
            Find a project
          </Link>
        }
      />
      <div className="mb-4 w-56">
        <LabeledSelect
          value={status}
          onValueChange={setStatus}
          options={STATUS_OPTIONS}
        />
      </div>
      {feedback === undefined ? (
        <ListSkeleton />
      ) : feedback.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="You have not shared feedback yet"
          description="Open a published project and choose Submit feedback."
          action={
            <Link href="/citizen/explore" className={buttonVariants()}>
              Explore projects
            </Link>
          }
        />
      ) : shown.length === 0 ? (
        <EmptyState title="No feedback with this status" />
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((f) => (
            <li key={f._id}>
              <Link
                href={`/citizen/feedback/${f._id}`}
                className="flex flex-col gap-2 rounded-md border border-border bg-card p-4 transition-colors hover:border-primary/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{f.projectName}</span>
                  <Badge variant="outline">
                    {feedbackStatusLabel(f.citizenStatus)}
                  </Badge>
                </div>
                <p
                  className="line-clamp-2 text-sm text-muted-foreground"
                  lang={f.language}
                >
                  {f.content}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDate(f.submittedAt)} · {LANGUAGE_NAMES[f.language]} ·{" "}
                  {categoryLabel(f.citizenCategory)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}