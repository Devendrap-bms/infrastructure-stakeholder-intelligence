"use client";

import { useAction, useQuery } from "convex/react";
import { Bot, MessageCircleQuestion, SendHorizontal } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { LabeledSelect } from "@/components/app/labeled-select";
import type { AppLanguage } from "@/components/app/language-provider";
import { ListSkeleton, Notice } from "@/components/app/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/convex-client";
import {
  formatDateTime,
  isAppLanguage,
  LANGUAGE_SELECT_OPTIONS,
} from "@/lib/domain";
import type { QaEntry, QaSegment, QaSource } from "@/lib/types";
import type { Id } from "../../../convex/_generated/dataModel";

const SUGGESTED_QUESTIONS = [
  "What is this project?",
  "Why is this project being built?",
  "What benefits will it provide?",
  "Which areas will be affected?",
  "When will it be completed?",
  "Have similar projects faced problems in the past?",
];

const SEGMENT_LABELS: Record<
  QaSegment["classification"],
  { label: string; variant: "default" | "outline" | "secondary" }
> = {
  documented_fact: { label: "From project information", variant: "default" },
  citizen_concern: { label: "Citizen concern", variant: "secondary" },
  historical_analogy: {
    label: "Historical example, not about this project",
    variant: "secondary",
  },
  unsupported: { label: "Not available", variant: "outline" },
};

function sourceKind(source: QaSource): string {
  if (source.type === "project") return "Project information";
  if (source.type === "document") return "Public document";
  if (source.type === "historical_evidence") return "Historical example";
  return source.type;
}

function AnswerCard({ segments }: { segments: QaSegment[] }) {
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border bg-card p-4">
      {segments.map((segment, index) => {
        const meta = SEGMENT_LABELS[segment.classification];
        return (
          <div
            key={`${segment.classification}-${index}`}
            className="flex flex-col gap-1.5"
          >
            <Badge variant={meta.variant} className="w-fit">
              {meta.label}
            </Badge>
            <p className="whitespace-pre-line text-sm">{segment.text}</p>
            {segment.sources.length > 0 ? (
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none hover:text-foreground">
                  Sources ({segment.sources.length})
                </summary>
                <ul className="mt-1.5 flex flex-col gap-1.5 border-l border-border pl-3">
                  {segment.sources.map((source) => (
                    <li
                      key={`${source.type}-${source.id}-${source.passage?.slice(0, 20)}`}
                    >
                      <span className="font-medium text-foreground">
                        {source.title}
                      </span>{" "}
                      <span>({sourceKind(source)})</span>
                      {source.passage ? (
                        <p className="mt-0.5 line-clamp-3">{source.passage}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function QaConversation({
  projectId,
  compact = false,
  base = "/citizen/explore",
}: {
  projectId: Id<"projects">;
  compact?: boolean;
  base?: string;
}) {
  const history = useQuery(api.citizen_qa.getProjectQuestionHistory, {
    projectId,
  }) as QaEntry[] | undefined;
  const profile = useQuery(api.profile.getMyProfile, {});
  const ask = useAction(api.citizen_qa.askProjectQuestion);

  const [question, setQuestion] = useState("");
  const [language, setLanguage] = useState<AppLanguage>("en");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const languageSet = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);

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

  const count = history?.length ?? 0;
  useEffect(() => {
    if (!compact && (count > 0 || pending))
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [count, pending, compact]);

  async function submit(text: string) {
    const trimmed = text.trim();
    if (pending) return;
    if (trimmed.length < 3) {
      setError("Type your question first.");
      return;
    }
    setError(null);
    setPending(trimmed);
    try {
      await ask({ projectId, question: trimmed, language });
      setQuestion("");
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Your question could not be sent.";
      setError(message.replace(/^.*Uncaught Error:\s*/, ""));
      toast.error("Your question could not be sent.");
    } finally {
      setPending(null);
    }
  }

  const shown = compact ? (history ?? []).slice(-2) : (history ?? []);

  return (
    <div className="flex flex-col gap-4">
      <Notice title="How answers are made">
        Answers are generated by a project-aware AI assistant using semantic
        retrieval over this project&apos;s public information, approved public
        documents, and historical examples, in your selected language. Check
        anything important with the responsible department.
      </Notice>

      {history === undefined ? (
        <ListSkeleton rows={2} />
      ) : shown.length === 0 && !pending ? (
        <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-border px-4 py-8 text-center">
          <MessageCircleQuestion
            className="h-7 w-7 text-muted-foreground"
            aria-hidden
          />
          <p className="text-sm text-muted-foreground">
            You have not asked about this project yet. Try one of these:
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {SUGGESTED_QUESTIONS.slice(0, compact ? 3 : 6).map((s) => (
              <Button
                key={s}
                variant="outline"
                size="sm"
                disabled={!!pending}
                onClick={() => submit(s)}
              >
                {s}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <ol className="flex flex-col gap-5">
          {shown.map((entry) => (
            <li
              key={entry._id ?? entry.createdAt}
              className="flex flex-col gap-2"
            >
              <div className="ml-auto max-w-[85%] rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">
                <p lang={entry.language}>{entry.question}</p>
              </div>
              <AnswerCard segments={entry.answer} />
              <p className="text-xs text-muted-foreground">
                {formatDateTime(entry.createdAt)}
              </p>
            </li>
          ))}
          {pending ? (
            <li className="flex flex-col gap-2" aria-live="polite">
              <div className="ml-auto max-w-[85%] rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">
                <p>{pending}</p>
              </div>
              <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-4">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            </li>
          ) : null}
        </ol>
      )}
      <div ref={endRef} />

      {shown.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">
            Suggested questions
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_QUESTIONS.slice(0, compact ? 3 : 6).map((s) => (
              <Button
                key={s}
                type="button"
                variant="outline"
                size="sm"
                disabled={!!pending}
                onClick={() => void submit(s)}
              >
                {s}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      {compact && count > 2 ? (
        <Link
          href={`${base}/${projectId}/qa`}
          className="text-sm text-primary hover:underline"
        >
          View all {count} questions
        </Link>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(question);
        }}
        className="flex flex-col gap-2"
      >
        <label htmlFor={`qa-${compact ? "c" : "f"}`} className="sr-only">
          Your question
        </label>
        <Textarea
          id={`qa-${compact ? "c" : "f"}`}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          lang={language}
          maxLength={1000}
          rows={compact ? 2 : 3}
          placeholder="Ask a question about this project"
          aria-invalid={!!error}
          aria-describedby={error ? "qa-error" : undefined}
        />
        {error ? (
          <p id="qa-error" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-52">
            <LabeledSelect
              value={language}
              onValueChange={(v) => isAppLanguage(v) && setLanguage(v)}
              options={LANGUAGE_SELECT_OPTIONS}
            />
          </div>
          <Button type="submit" disabled={!!pending} className="ml-auto">
            {pending ? (
              <Bot className="animate-pulse" aria-hidden />
            ) : (
              <SendHorizontal aria-hidden />
            )}
            {pending ? "Generating answer…" : "Ask"}
          </Button>
        </div>
      </form>
    </div>
  );
}