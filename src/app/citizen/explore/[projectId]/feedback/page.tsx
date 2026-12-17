"use client";

import { useMutation, useQuery } from "convex/react";
import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { describedBy, Field } from "@/components/app/field";
import { LabeledSelect } from "@/components/app/labeled-select";
import type { AppLanguage } from "@/components/app/language-provider";
import { EmptyState, ListSkeleton, Notice } from "@/components/app/page-states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/convex-client";
import {
  CITIZEN_CATEGORIES,
  type CitizenCategory,
  isAppLanguage,
  LANGUAGE_SELECT_OPTIONS,
} from "@/lib/domain";
import type { PublicProject } from "@/lib/types";
import type { Id } from "../../../../../../convex/_generated/dataModel";

const MAX_LENGTH = 10000;
const NO_CATEGORY = "none";
const CATEGORY_OPTIONS = [
  { value: NO_CATEGORY, label: "No category" },
  ...CITIZEN_CATEGORIES.map((c) => ({
    value: c.value as string,
    label: c.label,
  })),
];

function newSubmissionKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function FeedbackForm({ projectId }: { projectId: Id<"projects"> }) {
  const project = useQuery(api.projects.getPublishedProject, { projectId }) as
    | PublicProject
    | null
    | undefined;
  const profile = useQuery(api.profile.getMyProfile, {});
  const submit = useMutation(api.citizen_portal.submitCitizenFeedback);

  const [content, setContent] = useState("");
  const [language, setLanguage] = useState<AppLanguage>("en");
  const [category, setCategory] = useState(NO_CATEGORY);
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{
    id: Id<"citizen_feedback">;
    duplicate: boolean;
  } | null>(null);
  const languageSet = useRef(false);
  const submissionKey = useRef(newSubmissionKey());

  useEffect(() => {
    if (
      !languageSet.current &&
      profile &&
      isAppLanguage(profile.preferredLanguage)
    ) {
      setLanguage(profile.preferredLanguage);
      languageSet.current = true;
    }
  }, [profile]);

  if (project === undefined) return <ListSkeleton rows={2} />;
  if (project === null) {
    return (
      <EmptyState
        title="This project is not open for feedback"
        description="Feedback can only be shared on published projects."
        action={
          <Link
            href="/citizen/explore"
            className={buttonVariants({ variant: "outline" })}
          >
            Back to projects
          </Link>
        }
      />
    );
  }

  if (done) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-md border border-border bg-card p-6">
        <CheckCircle2 className="h-8 w-8 text-verified" aria-hidden />
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold">
            {done.duplicate
              ? "You already sent this feedback"
              : "Thank you. Your feedback was received."}
          </h2>
          <p className="max-w-[55ch] text-sm text-muted-foreground">
            Officials and analysts will review it. You can follow its progress
            at any time.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/citizen/feedback/${done.id}`}
            className={buttonVariants()}
          >
            View status
          </Link>
          <Link
            href={`/citizen/explore/${projectId}`}
            className={buttonVariants({ variant: "outline" })}
          >
            Back to project
          </Link>
        </div>
      </div>
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const trimmed = content.trim();
    if (!trimmed) {
      setError("Write your feedback before submitting.");
      return;
    }
    if (trimmed.length > MAX_LENGTH) {
      setError(
        `Feedback can be at most ${MAX_LENGTH.toLocaleString()} characters.`,
      );
      return;
    }
    setError(undefined);
    setSubmitting(true);
    try {
      const result = await submit({
        projectId,
        content: trimmed,
        language,
        citizenCategory:
          category === NO_CATEGORY ? undefined : (category as CitizenCategory),
        submissionKey: submissionKey.current,
      });
      setDone({ id: result.feedbackId, duplicate: result.duplicate });
    } catch (e) {
      const message =
        e instanceof Error
          ? e.message.replace(/^.*Uncaught Error:\s*/, "")
          : "Please try again.";
      setError(message);
      toast.error("Your feedback was not sent.");
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex flex-col gap-5 rounded-md border border-border bg-card p-4 md:p-6"
    >
      <Notice title="Your privacy">
        Officials see a pseudonym such as Citizen-4F2A9C, not your name or
        email. You can follow your feedback under My feedback.
      </Notice>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="language" label="Language of your feedback">
          <LabeledSelect
            value={language}
            onValueChange={(v) => isAppLanguage(v) && setLanguage(v)}
            options={LANGUAGE_SELECT_OPTIONS}
          />
        </Field>
        <Field
          id="category"
          label="Concern category"
          hint="Optional. Choose the closest match."
        >
          <LabeledSelect
            value={category}
            onValueChange={setCategory}
            options={CATEGORY_OPTIONS}
          />
        </Field>
      </div>
      <Field id="content" label="Your feedback" error={error} required>
        <Textarea
          id="content"
          lang={language}
          rows={8}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={describedBy("content", error)}
        />
        <p className="text-right text-xs text-muted-foreground tabular-nums">
          {content.length.toLocaleString()} / {MAX_LENGTH.toLocaleString()}
        </p>
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="lg" disabled={submitting}>
          {submitting ? "Sending…" : "Submit feedback"}
        </Button>
        <Link
          href={`/citizen/explore/${projectId}`}
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}

export default function SubmitFeedbackPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId as Id<"projects">;
  const project = useQuery(api.projects.getPublishedProject, { projectId }) as
    | PublicProject
    | null
    | undefined;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={`/citizen/explore/${projectId}`}
          className="w-fit text-sm text-muted-foreground hover:text-foreground"
        >
          ← {project?.name ?? "Back to project"}
        </Link>
        <h1 className="font-heading text-3xl font-semibold">
          Share your feedback
        </h1>
        <p className="text-muted-foreground">
          Tell officials what matters to you about this project, in the language
          you are most comfortable with.
        </p>
      </div>
      <FeedbackForm projectId={projectId} />
    </div>
  );
}