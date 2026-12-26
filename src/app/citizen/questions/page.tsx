"use client";

import { useQuery } from "convex/react";
import { MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { EmptyState, ListSkeleton } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/convex-client";
import { formatDateTime, LANGUAGE_NAMES } from "@/lib/domain";
import type { QaEntry } from "@/lib/types";

export default function MyQuestionsPage() {
  const questions = useQuery(api.citizen_qa.listMyQuestions, { limit: 100 }) as
    | QaEntry[]
    | undefined;
  const grouped = useMemo(() => {
    const map = new Map<string, { name: string; items: QaEntry[] }>();
    for (const q of questions ?? []) {
      const group = map.get(q.projectId) ?? {
        name: q.projectName ?? "Project",
        items: [],
      };
      group.items.push(q);
      map.set(q.projectId, group);
    }
    return [...map.entries()];
  }, [questions]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col">
      <SheetHeader
        title="My questions"
        description="Questions you asked and the answers you received."
        meta={[{ label: "Total", value: questions?.length ?? "…" }]}
      />
      {questions === undefined ? (
        <ListSkeleton />
      ) : questions.length === 0 ? (
        <EmptyState
          icon={MessageCircleQuestion}
          title="You have not asked anything yet"
          description="Open a published project and use Ask a question."
          action={
            <Link href="/citizen/explore" className={buttonVariants()}>
              Explore projects
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          {grouped.map(([projectId, group]) => (
            <section
              key={projectId}
              aria-label={group.name}
              className="flex flex-col gap-2"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-lg font-semibold">{group.name}</h2>
                <Link
                  href={`/citizen/explore/${projectId}/qa`}
                  className="text-sm text-primary hover:underline"
                >
                  Continue
                </Link>
              </div>
              <ul className="flex flex-col gap-2">
                {group.items.map((q) => (
                  <li
                    key={q._id}
                    className="rounded-md border border-border bg-card p-4"
                  >
                    <details>
                      <summary className="flex cursor-pointer select-none flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-medium" lang={q.language}>
                          {q.question}
                        </span>
                        <Badge
                          variant={
                            q.insufficientEvidence ? "outline" : "secondary"
                          }
                        >
                          {q.insufficientEvidence
                            ? "No answer found"
                            : "Answered"}
                        </Badge>
                      </summary>
                      <div className="mt-3 flex flex-col gap-2 text-sm">
                        {q.answer.map((seg, i) => (
                          <p
                            key={`${q._id}-${i}`}
                            className="whitespace-pre-line text-muted-foreground"
                          >
                            {seg.text}
                          </p>
                        ))}
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(q.createdAt)} ·{" "}
                          {LANGUAGE_NAMES[q.language]}
                        </p>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}