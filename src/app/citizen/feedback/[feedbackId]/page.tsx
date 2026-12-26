"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FeedbackStepper } from "@/components/app/feedback-stepper";
import { ListSkeleton, Notice } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/convex-client";
import {
  categoryLabel,
  feedbackStatusLabel,
  formatDateTime,
  LANGUAGE_NAMES,
} from "@/lib/domain";
import type { MyFeedback } from "@/lib/types";
import type { Id } from "../../../../../convex/_generated/dataModel";

export default function FeedbackDetailPage() {
  const params = useParams<{ feedbackId: string }>();
  const feedbackId = params.feedbackId as Id<"citizen_feedback">;
  const feedback = useQuery(api.citizen_feedback.getMyFeedbackStatus, {
    feedbackId,
  }) as MyFeedback | undefined;

  if (feedback === undefined) return <ListSkeleton rows={3} />;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <SheetHeader
        title="Feedback details"
        description={feedback.projectName}
        meta={[
          {
            label: "Status",
            value: feedbackStatusLabel(feedback.citizenStatus),
          },
          { label: "Submitted", value: formatDateTime(feedback.submittedAt) },
          { label: "Language", value: LANGUAGE_NAMES[feedback.language] },
          { label: "Category", value: categoryLabel(feedback.citizenCategory) },
        ]}
        actions={
          <Link
            href={`/citizen/explore/${feedback.projectId}`}
            className={buttonVariants({ variant: "outline" })}
          >
            View project
          </Link>
        }
      />
      <section
        aria-labelledby="progress"
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 md:p-6"
      >
        <h2 id="progress" className="text-lg font-semibold">
          Progress
        </h2>
        <FeedbackStepper status={feedback.citizenStatus} />
      </section>
      <section
        aria-labelledby="your-feedback"
        className="flex flex-col gap-2 rounded-md border border-border bg-card p-4 md:p-6"
      >
        <h2 id="your-feedback" className="text-lg font-semibold">
          What you wrote
        </h2>
        <p className="whitespace-pre-line text-sm" lang={feedback.language}>
          {feedback.content}
        </p>
      </section>
      <Notice title="What the steps mean">
        "Classified" means the system grouped your feedback by topic using
        keyword rules. It is not a decision. Officials review feedback, and
        decisions on the project stay with the responsible department.
      </Notice>
    </div>
  );
}