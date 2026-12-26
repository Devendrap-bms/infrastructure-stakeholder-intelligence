"use client";

import { useQuery } from "convex/react";
import { ArrowUpDown, Search, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { DecisionMarker } from "@/components/app/decision-marker";
import { PanelBoundary } from "@/components/app/error-boundary";
import { LabeledSelect } from "@/components/app/labeled-select";
import { EmptyState, ListSkeleton, Notice } from "@/components/app/page-states";
import { RiskLevelBadge } from "@/components/app/risk-level-badge";
import { SheetHeader } from "@/components/app/sheet-header";
import { ProgressBar } from "@/components/motion/progress-bar";
import { StatTile } from "@/components/official/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/convex-client";
import { formatDateTime } from "@/lib/domain";
import type { ProjectPriority } from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";

type RankedProject = ProjectPriority & {
  location: string;
  category: string;
  publicationStatus: string;
  priorityScore: number;
  priorityLevel: "High" | "Medium" | "Low";
  riskLevel: "critical" | "high" | "medium" | "low" | "INSUFFICIENT_DATA";
  identifiedRisksCount: number;
  acceptedRisksCount: number;
  pendingRisksCount: number;
  verifiedEvidenceCount: number;
  pendingEvidenceCount: number;
  citizenFeedbackCount: number;
  historicalMatchesCount: number;
  lastAssessmentDate: number;
  assessmentStatus: "assessed" | "pending_review" | "insufficient_data";
};

type DashboardResult = {
  projects: RankedProject[];
  total: number;
  generatedAt: number;
};

const ALL = "all";

function priorityBadgeVariant(level: string) {
  if (level === "High") return "default";
  if (level === "Medium") return "secondary";
  return "outline";
}

function Ranking() {
  const { base } = useOfficialRole();
  const result = useQuery(
    api.prioritization.getRiskPrioritizationDashboard,
    {},
  ) as DashboardResult | undefined;

  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState(ALL);
  const [riskFilter, setRiskFilter] = useState(ALL);
  const [categoryFilter, setCategoryFilter] = useState(ALL);
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [sortBy, setSortBy] = useState("priority_desc");

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of result?.projects ?? []) {
      if (p.category) set.add(p.category);
    }
    return [
      { value: ALL, label: "All categories" },
      ...Array.from(set)
        .sort()
        .map((c) => ({ value: c, label: c })),
    ];
  }, [result]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const list = (result?.projects ?? []).filter((p) => {
      if (priorityFilter !== ALL && p.priorityLevel !== priorityFilter)
        return false;
      if (riskFilter !== ALL && p.riskLevel !== riskFilter) return false;
      if (categoryFilter !== ALL && p.category !== categoryFilter) return false;
      if (statusFilter !== ALL && p.assessmentStatus !== statusFilter)
        return false;
      if (
        needle &&
        !`${p.projectName} ${p.location} ${p.category}`
          .toLowerCase()
          .includes(needle)
      ) {
        return false;
      }
      return true;
    });

    const riskOrder = {
      critical: 4,
      high: 3,
      medium: 2,
      low: 1,
      INSUFFICIENT_DATA: 0,
    };

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "priority_asc":
          return a.priorityScore - b.priorityScore;
        case "risk_desc":
          return riskOrder[b.riskLevel] - riskOrder[a.riskLevel];
        case "category_asc":
          return a.category.localeCompare(b.category);
        case "location_asc":
          return a.location.localeCompare(b.location);
        case "date_desc":
          return b.lastAssessmentDate - a.lastAssessmentDate;
        default:
          return b.priorityScore - a.priorityScore;
      }
    });
  }, [
    result,
    search,
    priorityFilter,
    riskFilter,
    categoryFilter,
    statusFilter,
    sortBy,
  ]);

  if (result === undefined) return <ListSkeleton rows={4} />;
  if (result.projects.length === 0) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="No accessible projects to rank"
        description="Projects you own or are explicitly assigned to will appear here with their evidence-driven risk and priority rankings."
      />
    );
  }

  const totalRisks = result.projects.reduce(
    (s, p) => s + p.identifiedRisksCount,
    0,
  );
  const totalVerifiedEv = result.projects.reduce(
    (s, p) => s + p.verifiedEvidenceCount,
    0,
  );
  const totalPendingEv = result.projects.reduce(
    (s, p) => s + p.pendingEvidenceCount,
    0,
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Accessible projects" value={result.total} />
        <StatTile label="Identified risks" value={totalRisks} />
        <StatTile
          label="Verified evidence"
          value={totalVerifiedEv}
          hint="Officially verified items"
        />
        <StatTile
          label="Pending evidence"
          value={totalPendingEv}
          hint="Awaiting official verification"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search projects, locations, or categories"
            placeholder="Search project, location, or category"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <LabeledSelect
          value={priorityFilter}
          onValueChange={setPriorityFilter}
          options={[
            { value: ALL, label: "All priority levels" },
            { value: "High", label: "High priority" },
            { value: "Medium", label: "Medium priority" },
            { value: "Low", label: "Low priority" },
          ]}
        />
        <LabeledSelect
          value={riskFilter}
          onValueChange={setRiskFilter}
          options={[
            { value: ALL, label: "All risk levels" },
            { value: "critical", label: "Critical" },
            { value: "high", label: "High" },
            { value: "medium", label: "Medium" },
            { value: "low", label: "Low" },
            { value: "INSUFFICIENT_DATA", label: "Insufficient data" },
          ]}
        />
        <LabeledSelect
          value={categoryFilter}
          onValueChange={setCategoryFilter}
          options={categories}
        />
        <LabeledSelect
          value={statusFilter}
          onValueChange={setStatusFilter}
          options={[
            { value: ALL, label: "All assessment states" },
            { value: "assessed", label: "Verified & assessed" },
            { value: "pending_review", label: "Pending review" },
            { value: "insufficient_data", label: "Insufficient data" },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Calculated {formatDateTime(result.generatedAt)} · Showing{" "}
          {filtered.length} of {result.total} projects
        </span>
        <div className="flex items-center gap-2">
          <ArrowUpDown className="h-3.5 w-3.5" aria-hidden />
          <LabeledSelect
            value={sortBy}
            onValueChange={setSortBy}
            options={[
              { value: "priority_desc", label: "Sort: Priority (High → Low)" },
              { value: "priority_asc", label: "Sort: Priority (Low → High)" },
              { value: "risk_desc", label: "Sort: Risk level" },
              { value: "category_asc", label: "Sort: Category" },
              { value: "location_asc", label: "Sort: Location" },
              { value: "date_desc", label: "Sort: Last assessment date" },
            ]}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No projects match those filters"
          description="Clear or adjust your search or filter criteria."
        />
      ) : (
        <ol className="flex flex-col gap-3">
          {filtered.map((p) => (
            <li
              key={p.projectId}
              className="flex flex-col gap-3 rounded-md border border-border bg-card p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-muted-foreground tabular-nums">
                      #{p.rank}
                    </span>
                    <Link
                      href={`${base}/prioritization/${p.projectId}`}
                      className="text-base font-semibold hover:text-primary hover:underline"
                    >
                      {p.projectName}
                    </Link>
                    <Badge variant={priorityBadgeVariant(p.priorityLevel)}>
                      {p.priorityLevel} priority
                    </Badge>
                    <RiskLevelBadge level={p.riskLevel} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {p.category} · {p.location} · Last assessed{" "}
                    {formatDateTime(p.lastAssessmentDate)}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <DecisionMarker label="Decision support" />
                  <div className="text-right">
                    <span className="font-heading text-2xl font-semibold tabular-nums">
                      {p.priorityScore.toFixed(0)}
                    </span>
                    <span className="text-xs text-muted-foreground">/100</span>
                  </div>
                </div>
              </div>

              <ProgressBar
                value={p.priorityScore / 100}
                label={`${p.projectName} priority score`}
              />

              <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded border border-border bg-muted/30 px-2.5 py-1.5">
                  <span className="text-muted-foreground">Risks: </span>
                  <span className="font-medium tabular-nums">
                    {p.identifiedRisksCount}
                  </span>{" "}
                  <span className="text-muted-foreground">
                    ({p.acceptedRisksCount} accepted, {p.pendingRisksCount}{" "}
                    pending)
                  </span>
                </div>
                <div className="rounded border border-border bg-muted/30 px-2.5 py-1.5">
                  <span className="text-muted-foreground">Evidence: </span>
                  <span className="font-medium tabular-nums">
                    {p.verifiedEvidenceCount} verified
                  </span>{" "}
                  <span className="text-muted-foreground">
                    / {p.pendingEvidenceCount} pending
                  </span>
                </div>
                <div className="rounded border border-border bg-muted/30 px-2.5 py-1.5">
                  <span className="text-muted-foreground">Feedback: </span>
                  <span className="font-medium tabular-nums">
                    {p.citizenFeedbackCount}
                  </span>
                </div>
                <div className="rounded border border-border bg-muted/30 px-2.5 py-1.5">
                  <span className="text-muted-foreground">
                    Historical matches:{" "}
                  </span>
                  <span className="font-medium tabular-nums">
                    {p.historicalMatchesCount}
                  </span>
                </div>
                <div className="rounded border border-border bg-muted/30 px-2.5 py-1.5">
                  <Link
                    href={`${base}/prioritization/${p.projectId}`}
                    className="font-medium text-primary hover:underline"
                  >
                    Open risk intelligence →
                  </Link>
                </div>
              </div>

              <p className="text-sm">{p.recommendation}</p>
              <details className="text-sm">
                <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">
                  Score methodology &amp; component breakdown
                </summary>
                <p className="mt-2 text-muted-foreground">{p.explanation}</p>
                <ul className="mt-2 flex flex-col gap-2">
                  {Object.entries(p.components).map(([key, c]) => (
                    <li key={key} className="flex flex-col gap-1">
                      <div className="grid grid-cols-[12rem_1fr_3.5rem] items-center gap-3">
                        <span className="text-xs font-medium">{c.label}</span>
                        <ProgressBar
                          value={c.missingData && c.score === 0 ? 0 : c.score / 100}
                          label={`${c.label}`}
                        />
                        <span className="text-right text-xs tabular-nums text-muted-foreground">
                          {c.score.toFixed(0)}/100
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {c.explanation}
                        {c.missingData
                          ? " (Missing/unverified evidence flagged.)"
                          : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function PrioritizationView({
  title = "Risk & Project Prioritisation",
}: {
  title?: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <SheetHeader
        title={title}
        description="Dynamic, evidence-driven ranking of projects you are authorized to access. Unverified items and missing data are never counted as confirmed evidence."
      />
      <Notice title="Decision-support recommendation only">
        High-risk projects are not automatically deprioritized. Historical
        analogues provide context only and never serve as proof of current-project
        risks. Final decisions remain with authorized officials.
      </Notice>
      <PanelBoundary
        title="You don't have permission to access this resource"
        message="Risk & Project Prioritisation is restricted to authorized non-citizen roles."
      >
        <Ranking />
      </PanelBoundary>
    </div>
  );
}
