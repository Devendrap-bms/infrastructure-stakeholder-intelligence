"use client";

import { useQuery } from "convex/react";
import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PanelBoundary } from "@/components/app/error-boundary";
import { LabeledSelect } from "@/components/app/labeled-select";
import { EmptyState, ListSkeleton, Notice } from "@/components/app/page-states";
import { RiskLevelBadge } from "@/components/app/risk-level-badge";
import { SheetHeader } from "@/components/app/sheet-header";
import { StatTile } from "@/components/official/stat-tile";
import { api } from "@/lib/convex-client";
import type { OfficialProject, RiskRow } from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";
import type { Id } from "../../../convex/_generated/dataModel";

function ProjectRisks({
  projectId,
  base,
}: {
  projectId: Id<"projects">;
  base: string;
}) {
  const risks = useQuery(api.risk.getRisksForProject, { projectId }) as
    | RiskRow[]
    | undefined;
  const riskIntel = useQuery(api.risk.getProjectRiskIntelligence, { projectId }) as
    | any
    | undefined;

  const counts = useMemo(() => {
    const c = { critical: 0, high: 0, medium: 0, low: 0, INSUFFICIENT_DATA: 0 };
    for (const r of risks ?? []) c[r.riskLevel] += 1;
    return c;
  }, [risks]);

  if (risks === undefined || riskIntel === undefined) return <ListSkeleton rows={2} />;
  if (risks.length === 0) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="No risks identified for this project yet"
        description="Risks appear after documents are processed and evidence is linked. Until then, no risk is shown, and none is assumed."
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatTile label="Critical" value={counts.critical} />
        <StatTile label="High" value={counts.high} />
        <StatTile label="Medium" value={counts.medium} />
        <StatTile label="Low" value={counts.low} />
        <StatTile
          label="Not scored"
          value={counts.INSUFFICIENT_DATA}
          hint="Not enough documented data"
        />
      </div>

      {riskIntel && riskIntel.historicalAnalogues && riskIntel.historicalAnalogues.length > 0 ? (
        <div className="rounded-md border border-border bg-card p-4">
          <h3 className="text-sm font-semibold mb-1">Linked Historical Evidence Analogues</h3>
          <p className="text-xs text-muted-foreground mb-3">
            {riskIntel.historicalAnalogues.length} historical record(s) linked based on matching project characteristics. Context only — not proof.
          </p>
          <ul className="flex flex-col gap-2">
            {riskIntel.historicalAnalogues.map((h: any) => (
              <li key={h._id} className="text-xs border-l-2 border-primary/50 pl-2 py-1">
                <span className="font-medium">{h.title}</span> ({h.source || "Historical Case"}) — Match Score: {Math.round((h.matchScore || 0) * 100)}% ({h.matchStrength})
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
        {risks.map((r) => (
          <li key={r._id}>
            <Link
              href={`${base}/risk/${r._id}`}
              className="flex flex-col gap-1 px-4 py-3 hover:bg-muted"
            >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium">{r.title}</span>
                <RiskLevelBadge level={r.riskLevel} />
              </span>
              <span className="line-clamp-2 text-sm text-muted-foreground">
                {r.description}
              </span>
              <span className="text-xs text-muted-foreground">
                {r.category} · {r.status}
                {r.inherentRiskScore == null
                  ? " · Insufficient corroborated evidence for severity"
                  : ` · Inherent score: ${r.inherentRiskScore}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RiskOverviewView() {
  const { base } = useOfficialRole();
  const projects = useQuery(api.projects.listProjects, {}) as
    | OfficialProject[]
    | undefined;
  const [selected, setSelected] = useState("");

  useEffect(() => {
    if (!selected && projects && projects.length > 0)
      setSelected(projects[0]._id);
  }, [projects, selected]);

  const options = (projects ?? []).map((p) => ({
    value: p._id as string,
    label: p.name,
  }));

  return (
    <div className="flex flex-col gap-4">
      <SheetHeader
        title="Risk analysis"
        description="Risks per project, with the evidence behind each one."
        meta={[{ label: "Projects", value: projects?.length ?? "…" }]}
      />
      <Notice title="How to read this">
        Historical cases are context. They are not proof the same will happen
        here. Severity appears only where it was documented, and mitigation
        effectiveness stays "not assessed" until it has been measured.
      </Notice>
      {projects === undefined ? (
        <ListSkeleton rows={2} />
      ) : projects.length === 0 ? (
        <EmptyState
          title="No projects to analyse"
          description="Projects you can access will be listed here."
        />
      ) : (
        <>
          <div className="max-w-md">
            <LabeledSelect
              value={selected}
              onValueChange={setSelected}
              options={options}
              placeholder="Choose a project"
            />
          </div>
          {selected ? (
            <PanelBoundary
              key={selected}
              title="Risks are not available"
              message="You may not have access to this project's risk analysis."
            >
              <ProjectRisks
                projectId={selected as Id<"projects">}
                base={base}
              />
            </PanelBoundary>
          ) : null}
        </>
      )}
    </div>
  );
}