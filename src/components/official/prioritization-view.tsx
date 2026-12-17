"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { DecisionMarker } from "@/components/app/decision-marker";
import { PanelBoundary } from "@/components/app/error-boundary";
import { EmptyState, ListSkeleton, Notice } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { ProgressBar } from "@/components/motion/progress-bar";
import { api } from "@/lib/convex-client";
import { formatDateTime } from "@/lib/domain";
import type { ProjectPriority } from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";

type Result = {
  projects: ProjectPriority[];
  total: number;
  generatedAt: number;
};

function Ranking({ limit }: { limit?: number }) {
  const { base } = useOfficialRole();
  const result = useQuery(api.prioritization.getPrioritizedProjects, {
    includeDrafts: true,
    limit,
  }) as Result | undefined;
  if (result === undefined) return <ListSkeleton />;
  if (result.projects.length === 0) {
    return (
      <EmptyState
        title="Nothing to rank yet"
        description="Projects with enough information will be ranked here."
      />
    );
  }
  return (
    <>
      <p className="text-xs text-muted-foreground">
        Calculated {formatDateTime(result.generatedAt)} · {result.total}{" "}
        projects
      </p>
      <ol className="flex flex-col gap-3">
        {result.projects.map((p) => (
          <li
            key={p.projectId}
            className="flex flex-col gap-3 rounded-md border border-border bg-card p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                href={`${base}/projects/${p.projectId}`}
                className="font-medium hover:text-primary"
              >
                <span className="mr-2 text-muted-foreground tabular-nums">
                  #{p.rank}
                </span>
                {p.projectName}
              </Link>
              <div className="flex items-center gap-3">
                <DecisionMarker label="Official decision needed" />
                <span className="font-heading text-xl font-semibold tabular-nums">
                  {p.overallScore.toFixed(1)}
                </span>
              </div>
            </div>
            <ProgressBar
              value={p.overallScore / 100}
              label={`${p.projectName} overall score`}
            />
            <p className="text-sm">{p.recommendation}</p>
            <details className="text-sm">
              <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">
                Why this ranking
              </summary>
              <p className="mt-2 text-muted-foreground">{p.explanation}</p>
              <ul className="mt-2 flex flex-col gap-2">
                {Object.entries(p.components).map(([key, c]) => (
                  <li
                    key={key}
                    className="grid grid-cols-[10rem_1fr_3rem] items-center gap-3"
                  >
                    <span className="text-xs">{c.label}</span>
                    <ProgressBar
                      value={c.missingData ? 0 : c.score / 100}
                      label={`${c.label}`}
                    />
                    <span className="text-right text-xs tabular-nums text-muted-foreground">
                      {c.missingData ? "n/a" : c.score.toFixed(0)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ol>
    </>
  );
}

export function PrioritizationView({
  title = "Prioritization",
}: {
  title?: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <SheetHeader
        title={title}
        description="Projects ranked with the reasons for each rank."
      />
      <Notice title="Support for officials, not a decision">
        Scores combine several factors, not just how many people responded.
        Missing data is shown as missing, never as zero. Final decisions stay
        with officials.
      </Notice>
      <PanelBoundary
        title="Prioritization is not available"
        message="You may not have access to prioritization for these projects."
      >
        <Ranking />
      </PanelBoundary>
    </div>
  );
}