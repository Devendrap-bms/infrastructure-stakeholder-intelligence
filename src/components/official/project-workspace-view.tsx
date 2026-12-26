"use client";

import { useMutation, useQuery } from "convex/react";
import { Check, Flag, Pencil } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PanelBoundary } from "@/components/app/error-boundary";
import { EmptyState, ListSkeleton, Notice } from "@/components/app/page-states";
import { RiskLevelBadge } from "@/components/app/risk-level-badge";
import { SheetHeader } from "@/components/app/sheet-header";
import { ProgressBar } from "@/components/motion/progress-bar";
import {
  classifierLabel,
  LifecycleBadge,
  PublicationBadge,
  ReviewBadge,
} from "@/components/official/badges";
import { ProjectDocuments } from "@/components/official/project-documents";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/convex-client";
import {
  formatDate,
  formatDateTime,
  formatRupees,
  placeLine,
} from "@/lib/domain";
import type {
  OfficialProject,
  ProjectPriority,
  QueueItem,
  RiskRow,
} from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";
import { cn } from "@/lib/utils";
import type { Id } from "../../../convex/_generated/dataModel";

const STAGES = ["draft", "planned", "published"] as const;
const STAGE_LABELS = {
  draft: "Draft",
  planned: "Planned",
  published: "Published",
} as const;

type Confirm = null | "publish" | "unpublish";

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-line text-sm font-medium">
        {value || "Not provided"}
      </dd>
    </div>
  );
}

function StageFlow({
  project,
  readiness,
}: {
  project: OfficialProject;
  readiness?: { ready: boolean; missing: string[] };
}) {
  const current =
    project.publicationStatus === "unpublished"
      ? 0
      : STAGES.indexOf(project.publicationStatus as (typeof STAGES)[number]);
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border bg-card p-4">
      <ol className="flex flex-wrap items-center gap-2 text-sm">
        {STAGES.map((stage, index) => (
          <li
            key={stage}
            className="flex items-center gap-2"
            aria-current={index === current ? "step" : undefined}
          >
            <span
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full border text-xs",
                index < current &&
                  "border-primary bg-primary text-primary-foreground",
                index === current && "border-primary text-primary",
                index > current && "border-border text-muted-foreground",
              )}
            >
              {index < current ? (
                <Check className="h-3.5 w-3.5" aria-hidden />
              ) : (
                index + 1
              )}
            </span>
            <span
              className={cn(
                index === current ? "font-medium" : "text-muted-foreground",
              )}
            >
              {STAGE_LABELS[stage]}
            </span>
            {index < STAGES.length - 1 ? (
              <span aria-hidden className="mx-1 text-muted-foreground">
                →
              </span>
            ) : null}
          </li>
        ))}
        {project.publicationStatus === "unpublished" ? (
          <span className="text-xs text-muted-foreground">
            (withdrawn from public view)
          </span>
        ) : null}
      </ol>
      <p className="text-xs text-muted-foreground">
        {project.publicationStatus === "published"
          ? "Citizens can see this project."
          : "Citizens cannot see this project. Draft and planned projects are private."}
      </p>
      {readiness && project.publicationStatus !== "published" ? (
        readiness.ready ? (
          <p className="flex items-center gap-1.5 text-sm text-verified">
            <Check className="h-4 w-4" aria-hidden /> Ready to publish.
          </p>
        ) : (
          <div className="text-sm">
            <p className="font-medium">Before publishing, add:</p>
            <ul className="list-disc pl-5 text-muted-foreground">
              {readiness.missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        )
      ) : null}
    </div>
  );
}

function FeedbackTab({
  projectId,
  base,
}: {
  projectId: Id<"projects">;
  base: string;
}) {
  const rows = useQuery(api.officials.listFeedbackQueue, {
    filter: "all",
    projectId,
    limit: 100,
  }) as QueueItem[] | undefined;
  if (rows === undefined) return <ListSkeleton rows={2} />;
  if (rows.length === 0)
    return (
      <EmptyState
        title="No feedback yet"
        description="Citizen feedback appears here once the project is published."
      />
    );
  return (
    <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
      {rows.map((r) => (
        <li key={r._id}>
          <Link
            href={`${base}/feedback/${r._id}`}
            className="flex flex-col gap-1 px-4 py-3 hover:bg-muted"
          >
            <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                {r.citizenAlias}
              </span>
              {formatDate(r.submittedAt)} · {classifierLabel(r.category)}
              <ReviewBadge status={r.humanReviewStatus} />
            </span>
            <span className="line-clamp-2 text-sm" lang={r.language}>
              {r.snippet}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function RiskTab({
  projectId,
  base,
}: {
  projectId: Id<"projects">;
  base: string;
}) {
  const risks = useQuery(api.risk.getRisksForProject, { projectId }) as
    | RiskRow[]
    | undefined;
  if (risks === undefined) return <ListSkeleton rows={2} />;
  if (risks.length === 0) {
    return (
      <EmptyState
        title="No risks identified yet"
        description="Risks appear after documents are processed and evidence is linked. Historical cases are context, not predictions."
      />
    );
  }
  return (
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
            <span className="line-clamp-2 text-xs text-muted-foreground">
              {r.description}
            </span>
            <span className="text-xs text-muted-foreground">
              {r.category} · {r.status}
              {r.inherentRiskScore == null
                ? " · Not scored: not enough documented data"
                : ""}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function PriorityTab({ projectId }: { projectId: Id<"projects"> }) {
  const priority = useQuery(api.prioritization.getProjectPriority, {
    projectId,
  }) as ProjectPriority | undefined;
  if (priority === undefined) return <ListSkeleton rows={2} />;
  return (
    <div className="flex flex-col gap-4">
      <Notice title="A recommendation, not a decision">
        This ranking supports officials. It never decides which project goes
        ahead.
      </Notice>
      <div className="flex flex-col gap-1 rounded-md border border-border bg-card p-4">
        <p className="text-sm text-muted-foreground">Overall score</p>
        <p className="font-heading text-3xl font-semibold tabular-nums">
          {priority.overallScore.toFixed(1)}
        </p>
        <p className="text-sm">{priority.recommendation}</p>
        <p className="text-sm text-muted-foreground">{priority.explanation}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {Object.entries(priority.components).map(([key, c]) => (
          <li
            key={key}
            className="flex flex-col gap-1.5 rounded-md border border-border bg-card p-4"
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium">{c.label}</span>
              <span className="text-sm tabular-nums text-muted-foreground">
                {c.missingData ? "No data" : c.score.toFixed(1)}
              </span>
            </div>
            <ProgressBar
              value={c.missingData ? 0 : c.score / 100}
              label={`${c.label}: ${c.missingData ? "no data" : c.score.toFixed(1)}`}
            />
            <p className="text-xs text-muted-foreground">
              {c.explanation}
              {c.isInferred ? " This is inferred, not documented." : ""}
              {c.missingData ? " Missing data is not scored as zero." : ""}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ActivityTab({ projectId }: { projectId: Id<"projects"> }) {
  const rows = useQuery(api.projects.getProjectActivity, { projectId }) as
    | {
        _id: string;
        action: string;
        summary: string;
        actorRole: string;
        createdAt: number;
      }[]
    | undefined;
  if (rows === undefined) return <ListSkeleton rows={2} />;
  if (rows.length === 0)
    return (
      <EmptyState
        title="No recorded activity"
        description="Edits, planning and publishing are recorded here."
      />
    );
  return (
    <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
      {rows.map((r) => (
        <li key={r._id} className="flex flex-col px-4 py-3">
          <span className="text-sm font-medium">{r.summary}</span>
          <span className="text-xs text-muted-foreground">
            {r.actorRole.replace("_", " ")} · {formatDateTime(r.createdAt)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ProjectWorkspaceView() {
  const { role, base } = useOfficialRole();
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId as Id<"projects">;
  const project = useQuery(api.projects.getProject, { projectId }) as
    | OfficialProject
    | null
    | undefined;
  const isOwner = Boolean(project?.isOwner);
  const canChangeStage =
    Boolean(project) &&
    (role === "admin" || role === "department_admin" || role === "project_manager") &&
    isOwner;
  const readiness = useQuery(
    api.projects.getPublishReadiness,
    canChangeStage ? { projectId } : "skip",
  ) as { ready: boolean; missing: string[] } | undefined;
  const setPlanned = useMutation(api.projects.setProjectPlanned);
  const toDraft = useMutation(api.projects.returnProjectToDraft);
  const publish = useMutation(api.projects.publishProject);
  const unpublish = useMutation(api.projects.unpublishProject);
  const department = useQuery(
    api.departments.getDepartment,
    project?.departmentId ? { departmentId: project.departmentId } : "skip",
  ) as { name: string } | null | undefined;

  const [tab, setTab] = useState("overview");
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);

  if (project === undefined) return <ListSkeleton rows={4} />;
  if (project === null) {
    return (
      <EmptyState
        title="You don't have permission to access this project"
        description="This project may not exist, or you are not authorized to view or manage it."
        action={
          <Link
            href={`${base}/projects`}
            className={buttonVariants({ variant: "outline" })}
          >
            Back to projects
          </Link>
        }
      />
    );
  }

  const canEdit =
    (role === "admin" && project.isOwner) ||
    ((role === "department_admin" || role === "project_manager") &&
      (project.isOwner || project.memberRole === "editor"));
  const stage = project.publicationStatus;

  async function act(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      toast.success(done);
      setConfirm(null);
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

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={`${base}/projects`}
        className="w-fit text-sm text-muted-foreground hover:text-foreground"
      >
        ← All projects
      </Link>
      <SheetHeader
        title={project.name}
        description={
          project.description.length > 200
            ? `${project.description.slice(0, 200)}…`
            : project.description
        }
        meta={[
          { label: "Stage", value: <PublicationBadge status={stage} /> },
          {
            label: "Progress",
            value: <LifecycleBadge status={project.status} />,
          },
          { label: "Department", value: department?.name ?? "Not assigned" },
          { label: "Updated", value: formatDate(project.updatedAt) },
        ]}
        actions={
          <>
            {canEdit ? (
              <Link
                href={`${base}/projects/${projectId}/edit`}
                className={buttonVariants({ variant: "outline" })}
              >
                <Pencil aria-hidden /> Edit details
              </Link>
            ) : null}
            {canChangeStage &&
            (stage === "draft" || stage === "unpublished") ? (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  act(() => setPlanned({ projectId }), "Moved to planned.")
                }
              >
                Move to planned
              </Button>
            ) : null}
            {canChangeStage &&
            (stage === "planned" || stage === "unpublished") ? (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  act(() => toDraft({ projectId }), "Returned to draft.")
                }
              >
                Back to draft
              </Button>
            ) : null}
            {canChangeStage && stage !== "published" ? (
              <Button
                disabled={busy || (readiness ? !readiness.ready : false)}
                onClick={() => setConfirm("publish")}
              >
                <Flag aria-hidden /> Publish
              </Button>
            ) : null}
            {canChangeStage && stage === "published" ? (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setConfirm("unpublish")}
              >
                Unpublish
              </Button>
            ) : null}
          </>
        }
      />

      <StageFlow
        project={project}
        readiness={canChangeStage ? readiness : undefined}
      />

      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
          <TabsTrigger value="feedback">Feedback</TabsTrigger>
          <TabsTrigger value="risk">Risk analysis</TabsTrigger>
          <TabsTrigger value="priority">Priority</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="pt-4">
          <dl className="grid gap-4 rounded-md border border-border bg-card p-4 sm:grid-cols-2 md:p-6">
            <Fact label="Category" value={project.category} />
            <Fact label="Project type" value={project.projectType} />
            <Fact
              label="Location"
              value={placeLine([
                project.location.address,
                project.city,
                project.district,
                project.state,
              ])}
            />
            <Fact
              label="Coordinates"
              value={`${project.location.lat}, ${project.location.lng}`}
            />
            <Fact
              label="Proposed start"
              value={formatDate(project.startDate)}
            />
            <Fact
              label="Expected completion"
              value={formatDate(project.expectedEndDate)}
            />
            <Fact
              label="Estimated budget"
              value={
                project.estimatedBudget != null
                  ? `${formatRupees(project.estimatedBudget)}${project.showBudgetPublicly ? " (shown publicly)" : " (internal)"}`
                  : null
              }
            />
            <Fact
              label="Published"
              value={
                project.publishedAt
                  ? formatDate(project.publishedAt)
                  : "Not published"
              }
            />
            <Fact label="Objectives" value={project.objectives} />
            <Fact label="Expected benefits" value={project.expectedBenefits} />
            <Fact
              label="Affected communities"
              value={project.affectedCommunities}
            />
            <Fact
              label="Stakeholders (internal)"
              value={project.stakeholders}
            />
          </dl>
        </TabsContent>
        <TabsContent value="documents" className="pt-4">
          <PanelBoundary>
            <ProjectDocuments projectId={projectId} canEdit={canEdit} />
          </PanelBoundary>
        </TabsContent>
        <TabsContent value="feedback" className="pt-4">
          <PanelBoundary>
            <FeedbackTab projectId={projectId} base={base} />
          </PanelBoundary>
        </TabsContent>
        <TabsContent value="risk" className="pt-4">
          <PanelBoundary>
            <RiskTab projectId={projectId} base={base} />
          </PanelBoundary>
        </TabsContent>
        <TabsContent value="priority" className="pt-4">
          <PanelBoundary>
            <PriorityTab projectId={projectId} />
          </PanelBoundary>
        </TabsContent>
        <TabsContent value="activity" className="pt-4">
          <PanelBoundary>
            <ActivityTab projectId={projectId} />
          </PanelBoundary>
        </TabsContent>
      </Tabs>

      <Dialog
        open={confirm !== null}
        onOpenChange={(o) => !o && !busy && setConfirm(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm === "publish"
                ? "Publish this project?"
                : "Unpublish this project?"}
            </DialogTitle>
            <DialogDescription>
              {confirm === "publish"
                ? "Citizens will be able to see its public details and public documents, and can then share feedback and ask questions."
                : "Citizens will no longer see it. Existing feedback and evidence are kept."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setConfirm(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                confirm === "publish"
                  ? act(() => publish({ projectId }), "Project published.")
                  : act(() => unpublish({ projectId }), "Project unpublished.")
              }
            >
              {busy
                ? "Working…"
                : confirm === "publish"
                  ? "Publish"
                  : "Unpublish"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}