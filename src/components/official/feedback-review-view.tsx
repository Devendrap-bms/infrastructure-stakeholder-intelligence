"use client";

import { useMutation, useQuery } from "convex/react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field } from "@/components/app/field";
import { LabeledSelect } from "@/components/app/labeled-select";
import { MethodBadge } from "@/components/app/method-badge";
import { EmptyState, ListSkeleton, Notice } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { classifierLabel, ReviewBadge } from "@/components/official/badges";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/convex-client";
import { categoryLabel, formatDateTime, LANGUAGE_NAMES } from "@/lib/domain";
import type { OfficialFeedback } from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";
import type { Id } from "../../../convex/_generated/dataModel";

const CATEGORIES = [
  "environmental",
  "social",
  "technical",
  "financial",
  "legal",
  "unclassified",
].map((c) => ({
  value: c,
  label: classifierLabel(c),
}));
const DECISIONS = [
  { value: "accepted", label: "Accept the classification" },
  { value: "corrected", label: "Correct it" },
  { value: "rejected", label: "Reject it" },
];

function Chips({ title, items }: { title: string; items?: string[] }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{title}</dt>
      <dd className="flex flex-wrap gap-1.5">
        {items.map((i) => (
          <span
            key={i}
            className="rounded-sm border border-border bg-muted px-2 py-0.5 text-xs"
          >
            {i}
          </span>
        ))}
      </dd>
    </div>
  );
}

export function FeedbackReviewView() {
  const { role } = useOfficialRole();
  const params = useParams<{ feedbackId: string }>();
  const feedbackId = params.feedbackId as Id<"citizen_feedback">;
  const feedback = useQuery(api.citizen_feedback.getFeedback, { feedbackId }) as
    | OfficialFeedback
    | null
    | undefined;
  const method = useQuery(api.officials.getFeedbackClassification, {
    feedbackId,
  }) as { method: string; isModelReady: boolean } | null | undefined;
  const humanReview = useMutation(api.citizen_feedback.submitHumanReview);
  const setStatus = useMutation(api.citizen_feedback.updateReviewStatus);
  const resolve = useMutation(api.citizen_portal.setFeedbackResolution);

  const [decision, setDecision] = useState("accepted");
  const [finalCategory, setFinalCategory] = useState("environmental");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  if (feedback === undefined) return <ListSkeleton rows={3} />;
  if (feedback === null)
    return (
      <EmptyState
        title="Feedback not found"
        description="It may have been removed, or you may not have access to it."
      />
    );

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      toast.success(done);
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message.replace(/^.*Uncaught Error:\s*/, "")
          : "That did not work.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitReview() {
    if (reason.trim().length < 5) {
      setReasonError(
        "Write a short reason (at least 5 characters) so others can follow your decision.",
      );
      return;
    }
    setReasonError(undefined);
    await run(
      () =>
        humanReview({
          feedbackId,
          decision: decision as "accepted" | "corrected" | "rejected",
          finalCategory:
            decision === "corrected"
              ? (finalCategory as "environmental")
              : undefined,
          reason: reason.trim(),
        }),
      "Your review was recorded.",
    );
    setReason("");
  }

  const f = feedback;
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <SheetHeader
        title="Feedback details"
        description={`From ${f.citizenAlias}. Names and emails are not shown to officials.`}
        meta={[
          { label: "Received", value: formatDateTime(f.submittedAt) },
          { label: "Language", value: LANGUAGE_NAMES[f.language] },
          { label: "Citizen chose", value: categoryLabel(f.citizenCategory) },
          {
            label: "Review",
            value: <ReviewBadge status={f.humanReviewStatus} />,
          },
        ]}
      />

      <section
        aria-labelledby="content"
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 md:p-6"
      >
        <h2 id="content" className="text-lg font-semibold">
          What the citizen wrote (original submission preserved)
        </h2>
        <p className="whitespace-pre-line text-sm" lang={f.language}>
          {f.content}
        </p>
        {(f as any).translatedContent ? (
          <div className="mt-2 rounded-md border border-border bg-muted/40 p-3">
            <p className="text-xs font-medium text-muted-foreground mb-1">
              English translation ({(f as any).translationStatus ?? "completed"})
            </p>
            <p className="whitespace-pre-line text-sm">
              {(f as any).translatedContent}
            </p>
          </div>
        ) : null}
      </section>

      <section
        aria-labelledby="classification"
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 md:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="classification" className="text-lg font-semibold">
            Classification &amp; Urgency
          </h2>
          {method ? (
            <MethodBadge
              method={method.method === "ml_model" ? "ml_model" : "keyword"}
            />
          ) : null}
        </div>
        {f.classificationStatus === "completed" ? (
          <dl className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">Suggested topic</dt>
              <dd className="text-sm font-medium">
                {classifierLabel(f.category)}
                {f.confidence != null
                  ? ` (${Math.round(f.confidence * 100)}% confidence)`
                  : ""}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">Urgency</dt>
              <dd className="text-sm font-medium">
                {(f as any).urgency ?? "UNKNOWN"}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">
                Detected language
              </dt>
              <dd className="text-sm font-medium">
                {f.detectedLanguage
                  ? LANGUAGE_NAMES[f.detectedLanguage]
                  : "Not detected"}
              </dd>
            </div>
            <Chips title="Locations" items={f.entities?.locations} />
            <Chips title="Stakeholders" items={f.entities?.stakeholders} />
            <Chips
              title="Infrastructure types"
              items={f.entities?.infrastructureTypes}
            />
          </dl>
        ) : (
          <Notice
            tone="warning"
            title={
              f.classificationStatus === "failed"
                ? "Classification failed"
                : "Not classified yet"
            }
          >
            {f.processingError ??
              "It will appear here once the classification service has processed it. You can still review it by hand."}
          </Notice>
        )}
        {method && !method.isModelReady ? (
          <p className="text-xs text-muted-foreground">
            This result came from keyword rules, not a trained model. Treat it
            as a starting point.
          </p>
        ) : null}
      </section>

      <section
        aria-labelledby="review"
        className="flex flex-col gap-4 rounded-md border border-border bg-card p-4 md:p-6"
      >
        <h2 id="review" className="text-lg font-semibold">
          Your review
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="decision" label="Decision">
            <LabeledSelect
              value={decision}
              onValueChange={setDecision}
              options={DECISIONS}
            />
          </Field>
          {decision === "corrected" ? (
            <Field id="category" label="Correct topic">
              <LabeledSelect
                value={finalCategory}
                onValueChange={setFinalCategory}
                options={CATEGORIES}
              />
            </Field>
          ) : null}
        </div>
        <Field id="reason" label="Reason" error={reasonError} required>
          <Textarea
            id="reason"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-invalid={!!reasonError}
            aria-describedby={describedBy("reason", reasonError)}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={submitReview}>
            Record review
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              run(
                () => setStatus({ feedbackId, status: "flagged" }),
                "Flagged for attention.",
              )
            }
          >
            Flag
          </Button>
          <Button
            variant="outline"
            disabled={busy || f.humanReviewStatus === "pending"}
            onClick={() =>
              run(
                () => setStatus({ feedbackId, status: "pending" }),
                "Moved back to the review queue.",
              )
            }
          >
            Back to queue
          </Button>
        </div>
      </section>

      <section
        aria-labelledby="outcome"
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 md:p-6"
      >
        <h2 id="outcome" className="text-lg font-semibold">
          Outcome for the citizen
        </h2>
        <p className="text-sm text-muted-foreground">
          Marking a concern as addressed or closed notifies the citizen. Only
          officials decide this; the classification never does.
          {f.resolutionStatus ? ` Currently: ${f.resolutionStatus}.` : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy || f.resolutionStatus === "addressed"}
            onClick={() =>
              run(
                () => resolve({ feedbackId, resolutionStatus: "addressed" }),
                "Marked as addressed.",
              )
            }
          >
            Mark addressed
          </Button>
          <Button
            variant="outline"
            disabled={busy || f.resolutionStatus === "closed"}
            onClick={() =>
              run(
                () => resolve({ feedbackId, resolutionStatus: "closed" }),
                "Feedback closed.",
              )
            }
          >
            Close
          </Button>
        </div>
      </section>

      {f.reviewHistory.length > 0 ? (
        <section aria-labelledby="history" className="flex flex-col gap-2">
          <h2 id="history" className="text-lg font-semibold">
            Review history
          </h2>
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
            {f.reviewHistory.map((h) => (
              <li
                key={`${h.reviewedAt}-${h.status}`}
                className="flex flex-col px-4 py-3 text-sm"
              >
                <span className="font-medium">
                  {h.status}
                  {h.notes ? `: ${h.notes}` : ""}
                </span>
                <span className="text-xs text-muted-foreground">
                  {role === "admin" ? h.reviewedBy : "A reviewer"} ·{" "}
                  {formatDateTime(h.reviewedAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}