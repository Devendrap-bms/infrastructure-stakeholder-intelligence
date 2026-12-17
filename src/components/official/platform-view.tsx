"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { ListSkeleton, Notice } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { StatTile } from "@/components/official/stat-tile";
import { api } from "@/lib/convex-client";
import { type AppRole, ROLE_LABELS } from "@/lib/nav";
import { useOfficialRole } from "@/lib/use-official-role";

const POLICIES = [
  [
    "Session",
    "Signed out after 3 hours without activity. This is a proposed policy and is set in the backend configuration.",
  ],
  [
    "Password reset",
    "No email is sent. An administrator hands over a one-time link that works for 1 hour.",
  ],
  [
    "Documents",
    "PDF, DOCX and TXT up to 50 MB. Documents are internal unless an official makes them public.",
  ],
  [
    "Publishing",
    "A project needs a name, a description of at least 20 characters, a category, state, district and start date.",
  ],
  [
    "Citizen identity",
    "Officials see a pseudonym per project. Administrators can look up identity only with a written reason, and each lookup is logged.",
  ],
  [
    "Classification",
    "Feedback is grouped by topic with keyword rules unless a trained model is deployed. Each result states which was used.",
  ],
] as const;

export function PlatformView() {
  const { base } = useOfficialRole();
  const summary = useQuery(api.officials.getPlatformSummary, {});
  if (summary === undefined) return <ListSkeleton />;

  return (
    <div className="flex flex-col gap-6">
      <SheetHeader
        title="Platform settings"
        description="Current platform activity and the rules it runs by."
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Users"
          value={summary.users.total}
          href={`${base}/users`}
          hint={`${summary.users.blocked} blocked`}
        />
        <StatTile
          label="Projects"
          value={summary.projects.total}
          href={`${base}/projects`}
          hint={`${summary.projects.published} published`}
        />
        <StatTile
          label="Feedback"
          value={summary.feedback.total}
          hint={`${summary.feedback.awaitingReview} awaiting review`}
        />
        <StatTile
          label="Departments"
          value={summary.departments}
          href={`${base}/departments`}
        />
      </div>

      <section aria-labelledby="roles" className="flex flex-col gap-2">
        <h2 id="roles" className="text-lg font-semibold">
          Users by role
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {Object.entries(summary.users.byRole).map(([role, n]) => (
            <li
              key={role}
              className="rounded-md border border-border bg-card px-3 py-2 text-sm"
            >
              <span className="text-muted-foreground">
                {ROLE_LABELS[role as AppRole] ?? role}
              </span>
              <span className="ml-2 font-medium tabular-nums">
                {n as number}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="requests" className="flex flex-col gap-2">
        <h2 id="requests" className="text-lg font-semibold">
          Access requests
        </h2>
        {summary.pendingRoleRequests.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No requests are waiting.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
            {summary.pendingRoleRequests.map(
              (u: {
                _id: string;
                name: string;
                email: string;
                requestedRole: string;
              }) => (
                <li key={u._id}>
                  <Link
                    href={`${base}/users/${u._id}`}
                    className="flex flex-col px-4 py-3 hover:bg-muted"
                  >
                    <span className="text-sm font-medium">{u.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {u.email} · asked for{" "}
                      {ROLE_LABELS[u.requestedRole as AppRole] ??
                        u.requestedRole}
                    </span>
                  </Link>
                </li>
              ),
            )}
          </ul>
        )}
      </section>

      <section aria-labelledby="verify" className="flex flex-col gap-2">
        <h2 id="verify" className="text-lg font-semibold">
          Officials waiting for verification
        </h2>
        {summary.pendingVerification.length === 0 ? (
          <p className="text-sm text-muted-foreground">Everyone is verified.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
            {summary.pendingVerification.map(
              (u: {
                _id: string;
                name: string;
                email: string;
                role: string;
              }) => (
                <li key={u._id}>
                  <Link
                    href={`${base}/users/${u._id}`}
                    className="flex flex-col px-4 py-3 hover:bg-muted"
                  >
                    <span className="text-sm font-medium">{u.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {u.email} · {ROLE_LABELS[u.role as AppRole] ?? u.role}
                    </span>
                  </Link>
                </li>
              ),
            )}
          </ul>
        )}
      </section>

      <section aria-labelledby="rules" className="flex flex-col gap-2">
        <h2 id="rules" className="text-lg font-semibold">
          Rules in force
        </h2>
        <Notice>
          These are set in the backend code, not on this page. Changing one
          needs a code change, so this page shows them without editing.
        </Notice>
        <dl className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
          {POLICIES.map(([label, text]) => (
            <div
              key={label}
              className="grid gap-1 px-4 py-3 sm:grid-cols-[10rem_1fr]"
            >
              <dt className="text-sm font-medium">{label}</dt>
              <dd className="text-sm text-muted-foreground">{text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}