"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PanelBoundary } from "@/components/app/error-boundary";
import { EmptyState, ListSkeleton, Notice } from "@/components/app/page-states";
import { RiskLevelBadge } from "@/components/app/risk-level-badge";
import { SheetHeader } from "@/components/app/sheet-header";
import { ProgressBar } from "@/components/motion/progress-bar";
import { StatTile } from "@/components/official/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/convex-client";
import { formatDateTime, LANGUAGE_NAMES, placeLine } from "@/lib/domain";
import type { ProjectPriority } from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";
import type { Id } from "../../../convex/_generated/dataModel";

export function RiskPrioritizationDetailView() {
  const { base } = useOfficialRole();
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId as Id<"projects">;

  const detail = useQuery(api.risk.getProjectRiskIntelligenceDetails, {
    projectId,
  }) as any;
  const priority = useQuery(api.prioritization.getProjectPriority, {
    projectId,
  }) as ProjectPriority | undefined;

  const updateRiskStatus = useMutation(api.risk.updateRiskStatus);
  const reviewEvidenceItem = useMutation(api.risk.reviewEvidenceItem);
  const assessRiskFactors = useMutation(api.risk.assessRiskFactors);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [tab, setTab] = useState("overview");

  if (detail === undefined || priority === undefined) {
    return <ListSkeleton rows={4} />;
  }

  if (!detail?.project) {
    return (
      <EmptyState
        title="You don't have permission to access this project"
        description="This project may not exist, or you are not authorized to view its risk intelligence."
        action={
          <Link
            href={`${base}/prioritization`}
            className={buttonVariants({ variant: "outline" })}
          >
            Back to Risk &amp; Project Prioritisation
          </Link>
        }
      />
    );
  }

  const p = detail.project;
  const locationText =
    placeLine([p.location?.address, p.city, p.district, p.state]) ||
    "Location not set";
  const risks = (detail.risks ?? []) as any[];
  const acceptedRisks = risks.filter((r) => r.status === "ACCEPTED");
  const pendingRisks = risks.filter((r) => r.status === "PENDING_REVIEW");
  const evidenceItems = (detail.evidenceItems ?? []) as any[];
  const verifiedEv = evidenceItems.filter(
    (e) => e.verificationStatus === "verified",
  );
  const unverifiedEv = evidenceItems.filter(
    (e) => e.verificationStatus !== "verified",
  );
  const historicalCases = (detail.historicalCases ?? []) as any[];
  const citizenFeedback = (detail.citizenFeedback ?? []) as any[];
  const mitigations = (detail.mitigations ?? []) as any[];
  const history = (detail.assessmentHistory ?? []) as any[];

  const dist = {
    critical: risks.filter((r) => r.riskLevel === "critical").length,
    high: risks.filter((r) => r.riskLevel === "high").length,
    medium: risks.filter((r) => r.riskLevel === "medium").length,
    low: risks.filter((r) => r.riskLevel === "low").length,
    insufficient: risks.filter((r) => r.riskLevel === "INSUFFICIENT_DATA")
      .length,
  };

  async function runAction(id: string, fn: () => Promise<unknown>, ok: string) {
    setBusyId(id);
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message.replace(/^.*Uncaught Error:\s*/, "")
          : "Action failed.",
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PanelBoundary
      title="You don't have permission to access this project"
      message="You are only able to inspect risk intelligence for projects you own or are assigned to."
    >
      <div className="flex flex-col gap-6">
        <Link
          href={`${base}/prioritization`}
          className="w-fit text-sm text-muted-foreground hover:text-foreground"
        >
          ← Risk &amp; Project Prioritisation
        </Link>

        <SheetHeader
          title={p.name}
          description={`${p.category ?? "Uncategorized"} · ${locationText}`}
          meta={[
            {
              label: "Priority score",
              value: `${priority.overallScore.toFixed(0)}/100`,
            },
            {
              label: "Department",
              value: p.departmentName ?? "Not assigned",
            },
            {
              label: "Accepted / Pending risks",
              value: `${acceptedRisks.length} / ${pendingRisks.length}`,
            },
            {
              label: "Verified / Pending evidence",
              value: `${verifiedEv.length} / ${unverifiedEv.length}`,
            },
          ]}
        />

        <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
          <TabsList className="flex-wrap">
            <TabsTrigger value="overview">A. Overview</TabsTrigger>
            <TabsTrigger value="risks">
              B. Identified risks ({risks.length})
            </TabsTrigger>
            <TabsTrigger value="historical">
              C. Historical comparison ({historicalCases.length})
            </TabsTrigger>
            <TabsTrigger value="citizen">
              D. Citizen concerns ({citizenFeedback.length})
            </TabsTrigger>
            <TabsTrigger value="mitigations">
              E. Mitigations ({mitigations.length})
            </TabsTrigger>
            <TabsTrigger value="evidence">
              F. Evidence &amp; verification ({evidenceItems.length})
            </TabsTrigger>
            <TabsTrigger value="history">
              G. Assessment history ({history.length})
            </TabsTrigger>
          </TabsList>

          {/* A. Project risk overview */}
          <TabsContent value="overview" className="pt-4 flex flex-col gap-4">
            <Notice title="Transparent priority & risk assessment">
              {priority.explanation}
            </Notice>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <StatTile label="Critical" value={dist.critical} />
              <StatTile label="High" value={dist.high} />
              <StatTile label="Medium" value={dist.medium} />
              <StatTile label="Low" value={dist.low} />
              <StatTile
                label="Insufficient data"
                value={dist.insufficient}
                hint="Awaiting corroborated evidence"
              />
            </div>

            <div className="rounded-md border border-border bg-card p-4 flex flex-col gap-3">
              <h2 className="text-base font-semibold">
                Priority component breakdown ({priority.overallScore.toFixed(0)}
                /100)
              </h2>
              {Object.entries(priority.components).map(([key, c]) => (
                <div key={key} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{c.label}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {c.score.toFixed(0)}/100
                    </span>
                  </div>
                  <ProgressBar value={c.score / 100} label={c.label} />
                  <p className="text-xs text-muted-foreground">
                    {c.explanation}
                  </p>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* B. Identified project risks */}
          <TabsContent value="risks" className="pt-4 flex flex-col gap-3">
            {risks.length === 0 ? (
              <EmptyState
                title="No risks identified yet"
                description="Upload and process project documents or collect citizen feedback to generate risk candidates."
              />
            ) : (
              risks.map((r) => (
                <div
                  key={r._id}
                  className="rounded-md border border-border bg-card p-4 flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`${base}/risk/${r._id}`}
                        className="text-base font-semibold hover:text-primary hover:underline"
                      >
                        {r.title}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        Category: {r.category} · Status: {r.status} ·{" "}
                        {r.inherentRiskScore != null
                          ? `Inherent score: ${r.inherentRiskScore} (L=${r.likelihood}, I=${r.impact}, E=${r.exposure})`
                          : "Severity: Insufficient documented data"}
                      </p>
                    </div>
                    <RiskLevelBadge level={r.riskLevel} />
                  </div>
                  <p className="text-sm">{r.description}</p>
                  <div className="text-xs text-muted-foreground">
                    Supporting evidence: {r.evidence?.length ?? 0} item(s) ·
                    Mitigations: {r.mitigations?.length ?? 0}
                    {r.residualRiskAssessment
                      ? ` · Residual risk: ${r.residualRiskAssessment}${r.residualRiskScore != null ? ` (${r.residualRiskScore})` : ""}`
                      : ""}
                  </div>
                  {detail.canEdit ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === r._id || r.status === "ACCEPTED"}
                        onClick={() =>
                          runAction(
                            r._id,
                            () =>
                              updateRiskStatus({
                                riskId: r._id,
                                status: "ACCEPTED",
                                notes: "Accepted after official review",
                              }),
                            "Risk accepted.",
                          )
                        }
                      >
                        Accept risk
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === r._id || r.status === "REJECTED"}
                        onClick={() =>
                          runAction(
                            r._id,
                            () =>
                              updateRiskStatus({
                                riskId: r._id,
                                status: "REJECTED",
                                notes: "Rejected after official review",
                              }),
                            "Risk rejected.",
                          )
                        }
                      >
                        Reject risk
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyId === r._id}
                        onClick={() =>
                          runAction(
                            r._id,
                            () =>
                              assessRiskFactors({
                                riskId: r._id,
                                likelihood: r.likelihood ?? 3,
                                impact: r.impact ?? 3,
                                exposure: r.exposure ?? 3,
                                justification:
                                  "Official baseline assessment from Risk & Project Prioritisation view",
                              }),
                            "Risk severity assessed.",
                          )
                        }
                      >
                        Record official L/I/E assessment
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </TabsContent>

          {/* C. Historical comparison */}
          <TabsContent value="historical" className="pt-4 flex flex-col gap-3">
            <Notice title="Historical context only — not confirmed current-project risks">
              Past infrastructure cases from PAIMANA and BBMP highlight
              recurring patterns in similar sectors or locations. They do not
              prove the same outcome will occur on this project.
            </Notice>
            {historicalCases.length === 0 ? (
              <EmptyState
                title="No historical matches linked yet"
                description="Insufficient historical evidence matched this project's characteristics."
              />
            ) : (
              historicalCases.map((h) => (
                <div
                  key={h._id}
                  className="rounded-md border border-border bg-card p-4 flex flex-col gap-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{h.title}</span>
                    <Badge variant="outline">
                      Match {Math.round((h.matchScore ?? 0) * 100)}% (
                      {h.matchStrength})
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Source: {h.source || "Historical record"}
                    {h.location ? ` · Location: ${h.location}` : ""}
                    {h.date ? ` · Date: ${h.date}` : ""}
                    {h.delayMonths != null
                      ? ` · Documented delay: ${h.delayMonths} months`
                      : ""}
                    {h.costOverrunPct != null
                      ? ` · Cost overrun: ${h.costOverrunPct}%`
                      : ""}
                  </p>
                  {h.description ? (
                    <p className="text-sm">{h.description}</p>
                  ) : null}
                  {h.matchingAttributes?.length > 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Why relevant: matched on {h.matchingAttributes.join(", ")}
                    </p>
                  ) : null}
                </div>
              ))
            )}
          </TabsContent>

          {/* D. Citizen concerns */}
          <TabsContent value="citizen" className="pt-4 flex flex-col gap-3">
            {citizenFeedback.length === 0 ? (
              <EmptyState
                title="No citizen feedback yet"
                description="Submitted citizen feedback in English, Telugu, or Kannada will appear here."
              />
            ) : (
              citizenFeedback.map((f) => (
                <div
                  key={f._id}
                  className="rounded-md border border-border bg-card p-4 flex flex-col gap-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium">
                      {f.citizenAlias} ·{" "}
                      {LANGUAGE_NAMES[f.language as keyof typeof LANGUAGE_NAMES] ??
                        f.language}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="secondary">{f.category}</Badge>
                      <Badge variant="outline">Urgency: {f.urgency}</Badge>
                      <Badge variant="outline">{f.humanReviewStatus}</Badge>
                    </div>
                  </div>
                  <p className="text-sm">{f.originalContent}</p>
                  {f.translatedContent ? (
                    <p className="rounded bg-muted/40 p-2 text-xs text-muted-foreground">
                      English translation ({f.translationStatus}):{" "}
                      {f.translatedContent}
                    </p>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    Confidence:{" "}
                    {f.confidence != null
                      ? `${Math.round(f.confidence * 100)}%`
                      : "n/a"}{" "}
                    · Verification: {f.verificationStatus} (citizen reports are
                    not automatically verified documentary facts)
                  </p>
                </div>
              ))
            )}
          </TabsContent>

          {/* E. Mitigation recommendations */}
          <TabsContent
            value="mitigations"
            className="pt-4 flex flex-col gap-3"
          >
            {mitigations.length === 0 ? (
              <EmptyState
                title="No mitigations recorded yet"
                description="Propose or extract mitigation strategies from project risks."
              />
            ) : (
              mitigations.map((m) => (
                <div
                  key={m._id}
                  className="rounded-md border border-border bg-card p-4 flex flex-col gap-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{m.riskTitle}</span>
                    <Badge variant="outline">{m.status}</Badge>
                  </div>
                  <p className="text-sm">{m.description}</p>
                  <p className="text-xs text-muted-foreground">
                    Responsible department: {m.responsibleDepartment} ·
                    Category: {m.riskCategory}
                  </p>
                </div>
              ))
            )}
          </TabsContent>

          {/* F. Evidence and verification */}
          <TabsContent value="evidence" className="pt-4 flex flex-col gap-3">
            <Notice title="Verification discipline">
              Extracted document statements, citizen reports, and historical
              analogues remain unverified until an authorized official reviews
              and verifies them.
            </Notice>
            {evidenceItems.length === 0 ? (
              <EmptyState
                title="No evidence items recorded yet"
                description="Process project documents or link feedback to create traceable evidence items."
              />
            ) : (
              evidenceItems.map((ev) => (
                <div
                  key={ev._id}
                  className="rounded-md border border-border bg-card p-4 flex flex-col gap-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">
                      {ev.sourceTitle} ({ev.evidenceType})
                    </span>
                    <Badge
                      variant={
                        ev.verificationStatus === "verified"
                          ? "default"
                          : "secondary"
                      }
                    >
                      {ev.verificationStatus}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Linked risk: {ev.riskTitle} · Category: {ev.riskCategory} ·
                    Added {formatDateTime(ev.addedAt)}
                  </p>
                  {ev.sourcePassage ? (
                    <p className="text-sm whitespace-pre-line">
                      {ev.sourcePassage}
                    </p>
                  ) : null}
                  {detail.canEdit ? (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={
                          busyId === ev._id ||
                          ev.verificationStatus === "verified"
                        }
                        onClick={() =>
                          runAction(
                            ev._id,
                            () =>
                              reviewEvidenceItem({
                                evidenceItemId: ev._id,
                                verificationStatus: "verified",
                              }),
                            "Evidence verified.",
                          )
                        }
                      >
                        Verify evidence
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={
                          busyId === ev._id ||
                          ev.verificationStatus === "unverified"
                        }
                        onClick={() =>
                          runAction(
                            ev._id,
                            () =>
                              reviewEvidenceItem({
                                evidenceItemId: ev._id,
                                verificationStatus: "unverified",
                              }),
                            "Evidence marked unverified.",
                          )
                        }
                      >
                        Mark unverified
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </TabsContent>

          {/* G. Assessment history */}
          <TabsContent value="history" className="pt-4 flex flex-col gap-2">
            {history.length === 0 ? (
              <EmptyState
                title="No assessment history recorded yet"
                description="Risk reviews, evidence verifications, and priority updates appear here."
              />
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border bg-card">
                {history.map((h, i) => (
                  <li key={i} className="px-4 py-3 flex flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{h.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(h.timestamp)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{h.notes}</p>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </PanelBoundary>
  );
}
