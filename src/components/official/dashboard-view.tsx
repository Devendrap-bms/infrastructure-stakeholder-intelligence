"use client";

import { useQuery } from "convex/react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { EmptyState, ListSkeleton } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { ProgressBar } from "@/components/motion/progress-bar";
import { Reveal } from "@/components/motion/reveal";
import { StatTile } from "@/components/official/stat-tile";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/convex-client";
import { formatDateTime } from "@/lib/domain";
import { ROLE_LABELS } from "@/lib/nav";
import type { OfficialOverview } from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";

const ACTION_LABELS: Record<string, string> = {
  "project.published": "Published",
  "project.unpublished": "Unpublished",
  "project.planned": "Set to planned",
  "project.draft": "Returned to draft",
  "project.updated": "Updated",
  "project.manager_assigned": "Manager assigned",
};

function Block({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Reveal>
      <section aria-label={title} className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {children}
      </section>
    </Reveal>
  );
}

export function OfficialDashboardView() {
  const { role, base } = useOfficialRole();
  const overview = useQuery(api.officials.getOfficialOverview, {}) as
    | OfficialOverview
    | undefined;
  const platform = useQuery(
    api.officials.getPlatformSummary,
    role === "admin" ? {} : "skip",
  );
  const profile = useQuery(api.profile.getMyProfile, {});

  if (overview === undefined) return <ListSkeleton rows={4} />;
  const { projects, feedback } = overview;
  const maxStage = Math.max(
    1,
    projects.draft,
    projects.planned,
    projects.published,
    projects.unpublished,
  );

  const primary =
    role === "project_manager"
      ? { href: `${base}/projects/new`, label: "New project" }
      : role === "department_admin"
        ? { href: `${base}/assignments`, label: "Assign managers" }
        : role === "analyst"
          ? { href: `${base}/feedback`, label: "Open review queue" }
          : { href: `${base}/users`, label: "Manage users" };

  return (
    <div className="flex flex-col gap-8">
      <SheetHeader
        title={
          profile?.name ? `Welcome, ${profile.name.split(" ")[0]}` : "Welcome"
        }
        description={`${ROLE_LABELS[role]} dashboard. Numbers cover the projects you can access.`}
        meta={[
          { label: "Projects", value: projects.total },
          { label: "Published", value: projects.published },
          { label: "Feedback", value: feedback.total },
          { label: "Awaiting review", value: feedback.awaitingReview },
        ]}
        actions={
          <Link href={primary.href} className={buttonVariants()}>
            {primary.label} <ArrowRight aria-hidden />
          </Link>
        }
      />

      <Block title="Project status overview">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile
            label="Draft"
            value={projects.draft}
            href={`${base}/projects`}
            hint="Private and editable"
          />
          <StatTile
            label="Planned"
            value={projects.planned}
            href={`${base}/projects`}
            hint="Private, awaiting publication"
          />
          <StatTile
            label="Published"
            value={projects.published}
            href={`${base}/projects`}
            hint="Visible to citizens"
          />
          <StatTile
            label="Unpublished"
            value={projects.unpublished}
            href={`${base}/projects`}
            hint="Withdrawn from public view"
          />
        </div>
        <ul className="flex flex-col gap-2 rounded-md border border-border bg-card p-4">
          {(
            [
              ["Draft", projects.draft],
              ["Planned", projects.planned],
              ["Published", projects.published],
              ["Unpublished", projects.unpublished],
            ] as const
          ).map(([label, n]) => (
            <li
              key={label}
              className="grid grid-cols-[6rem_1fr_2rem] items-center gap-3 text-sm"
            >
              <span>{label}</span>
              <ProgressBar value={n / maxStage} label={`${label}: ${n}`} />
              <span className="text-right tabular-nums text-muted-foreground">
                {n}
              </span>
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Feedback">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile
            label="Received"
            value={feedback.total}
            hint={`${feedback.last7Days} in the last 7 days`}
            href={`${base}/feedback`}
          />
          <StatTile
            label="Pending review"
            value={feedback.awaitingReview}
            href={`${base}/feedback`}
            tone="attention"
          />
          <StatTile
            label="Unclassified"
            value={feedback.unclassified}
            hint="Not yet grouped by topic"
            href={
              role === "analyst" ? `${base}/classification` : `${base}/feedback`
            }
            tone="attention"
          />
          <StatTile
            label="Flagged"
            value={feedback.flagged}
            href={`${base}/feedback`}
            tone="attention"
          />
        </div>
      </Block>

      {platform ? (
        <Block title="Platform">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile
              label="Users"
              value={platform.users.total}
              href={`${base}/users`}
              hint={`${platform.users.blocked} blocked`}
            />
            <StatTile
              label="Access requests"
              value={platform.pendingRoleRequests.length}
              href={`${base}/users`}
              tone="attention"
              hint="Waiting for your decision"
            />
            <StatTile
              label="Officials to verify"
              value={platform.pendingVerification.length}
              href={`${base}/users`}
              tone="attention"
            />
            <StatTile
              label="Password reset requests"
              value={platform.pendingPasswordResets}
              href={`${base}/password-resets`}
              tone="attention"
            />
            <StatTile
              label="Departments"
              value={platform.departments}
              href={`${base}/departments`}
            />
          </div>
        </Block>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-2">
        <Block title="Projects requiring attention">
          {overview.attention.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="Nothing needs attention"
              description="Planned projects, failed documents and waiting feedback show up here."
            />
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
              {overview.attention.map((item) => (
                <li key={`${item.projectId}-${item.kind}`}>
                  <Link
                    href={`${base}/projects/${item.projectId}`}
                    className="flex flex-col px-4 py-3 hover:bg-muted"
                  >
                    <span className="text-sm font-medium">{item.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {item.reason}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Block>

        <Block title="Recent activity">
          {overview.recentActivity.length === 0 ? (
            <EmptyState
              title="No activity yet"
              description="Publishing, planning and edits are listed here."
            />
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
              {overview.recentActivity.map((a) => (
                <li key={a._id} className="flex flex-col px-4 py-3">
                  <span className="text-sm font-medium">
                    {ACTION_LABELS[a.action] ?? a.action} · {a.projectName}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {a.summary} · {formatDateTime(a.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Block>
      </div>

      <Block title="Risk analysis and trends">
        <p className="text-sm text-muted-foreground">
          Risk analysis is shown per project because evidence differs for each
          one. Open{" "}
          <Link href={`${base}/risk`} className="text-primary underline">
            Risk analysis
          </Link>{" "}
          to compare projects. Trends over time need more history than is stored
          today, so only the last 7 days are shown above.
        </p>
      </Block>
    </div>
  );
}