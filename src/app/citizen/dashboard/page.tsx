"use client";

import { useQuery } from "convex/react";
import { Bell, Compass, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { EmptyState, ListSkeleton } from "@/components/app/page-states";
import { ProjectCard } from "@/components/app/project-card";
import { SheetHeader } from "@/components/app/sheet-header";
import { Reveal } from "@/components/motion/reveal";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/convex-client";
import { feedbackStatusLabel, formatDate } from "@/lib/domain";
import type { MyFeedback, PublicProject, QaEntry } from "@/lib/types";

type Note = {
  _id: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: number;
  link?: string;
};

function Block({
  title,
  href,
  linkLabel,
  children,
}: {
  title: string;
  href?: string;
  linkLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <Reveal>
      <section aria-label={title} className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          {href ? (
            <Link href={href} className="text-sm text-primary hover:underline">
              {linkLabel ?? "View all"}
            </Link>
          ) : null}
        </div>
        {children}
      </section>
    </Reveal>
  );
}

export default function CitizenDashboardPage() {
  const profile = useQuery(api.profile.getMyProfile, {});
  const projects = useQuery(api.projects.listPublishedProjects, {}) as
    | PublicProject[]
    | undefined;
  const feedback = useQuery(api.citizen_feedback.listMyFeedback, {}) as
    | MyFeedback[]
    | undefined;
  const questions = useQuery(api.citizen_qa.listMyQuestions, { limit: 5 }) as
    | QaEntry[]
    | undefined;
  const notes = useQuery(api.notifications.listMyNotifications, { limit: 4 }) as
    | Note[]
    | undefined;

  const sorted = useMemo(
    () =>
      [...(projects ?? [])].sort(
        (a, b) =>
          (b.publishedAt ?? b.updatedAt) - (a.publishedAt ?? a.updatedAt),
      ),
    [projects],
  );
  const recentlyAdded = sorted.slice(0, 3);
  const inMyArea = useMemo(() => {
    if (!profile?.district && !profile?.state) return [];
    return sorted
      .filter((p) =>
        profile.district
          ? p.district?.toLowerCase() === profile.district.toLowerCase()
          : p.state === profile.state,
      )
      .slice(0, 3);
  }, [sorted, profile]);
  const updated = useMemo(
    () =>
      [...(projects ?? [])]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 3),
    [projects],
  );
  const unread = notes?.filter((n) => !n.read).length ?? 0;
  const firstName = profile?.name?.split(" ")[0];

  return (
    <div className="flex flex-col gap-8">
      <SheetHeader
        title={firstName ? `Welcome, ${firstName}` : "Welcome"}
        description="Follow projects near you, share what matters to you and track what happens next."
        meta={[
          { label: "Published projects", value: projects?.length ?? "…" },
          { label: "My feedback", value: feedback?.length ?? "…" },
          { label: "My questions", value: questions?.length ?? "…" },
          { label: "Unread notifications", value: notes ? unread : "…" },
        ]}
        actions={
          <Link href="/citizen/explore" className={buttonVariants()}>
            <Compass aria-hidden /> Explore projects
          </Link>
        }
      />

      <Block
        title="Recently added projects"
        href="/citizen/explore"
        linkLabel="Explore all"
      >
        {projects === undefined ? (
          <ListSkeleton rows={1} />
        ) : recentlyAdded.length === 0 ? (
          <EmptyState
            title="No projects are published yet"
            description="New projects will appear here."
          />
        ) : (
          <ul className="grid gap-4 md:grid-cols-3">
            {recentlyAdded.map((p) => (
              <li key={p._id}>
                <ProjectCard project={p} basePath="/citizen/explore" />
              </li>
            ))}
          </ul>
        )}
      </Block>

      <Block title="Projects in my area">
        {projects === undefined || profile === undefined ? (
          <ListSkeleton rows={1} />
        ) : inMyArea.length === 0 ? (
          <EmptyState
            title="No projects in your area yet"
            description={
              profile?.district
                ? `Nothing is published for ${profile.district} right now.`
                : "Add your district in your profile to see nearby projects."
            }
            action={
              !profile?.district ? (
                <Link
                  href="/citizen/profile/edit"
                  className={buttonVariants({ variant: "outline" })}
                >
                  Update profile
                </Link>
              ) : undefined
            }
          />
        ) : (
          <ul className="grid gap-4 md:grid-cols-3">
            {inMyArea.map((p) => (
              <li key={p._id}>
                <ProjectCard project={p} basePath="/citizen/explore" />
              </li>
            ))}
          </ul>
        )}
      </Block>

      <div className="grid gap-8 lg:grid-cols-2">
        <Block title="My submitted feedback" href="/citizen/feedback">
          {feedback === undefined ? (
            <ListSkeleton rows={2} />
          ) : feedback.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="You have not shared feedback yet"
              description="Open a project to share your view."
            />
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
              {feedback.slice(0, 4).map((f) => (
                <li key={f._id}>
                  <Link
                    href={`/citizen/feedback/${f._id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {f.projectName}
                      </span>
                      <span
                        className="block truncate text-xs text-muted-foreground"
                        lang={f.language}
                      >
                        {f.content}
                      </span>
                    </span>
                    <Badge variant="outline">
                      {feedbackStatusLabel(f.citizenStatus)}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Block>

        <Block title="My questions and answers" href="/citizen/questions">
          {questions === undefined ? (
            <ListSkeleton rows={2} />
          ) : questions.length === 0 ? (
            <EmptyState
              title="No questions yet"
              description="Open a project and ask about it in your language."
            />
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
              {questions.slice(0, 4).map((q) => (
                <li key={q._id}>
                  <Link
                    href={`/citizen/explore/${q.projectId}/qa`}
                    className="flex flex-col px-4 py-3 hover:bg-muted"
                  >
                    <span
                      className="truncate text-sm font-medium"
                      lang={q.language}
                    >
                      {q.question}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {q.projectName} · {formatDate(q.createdAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Block>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <Block title="Notifications" href="/citizen/notifications">
          {notes === undefined ? (
            <ListSkeleton rows={2} />
          ) : notes.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="Nothing new"
              description="Updates on your feedback will show here."
            />
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
              {notes.map((n) => (
                <li key={n._id} className="px-4 py-3">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {!n.read ? (
                      <span className="h-2 w-2 rounded-full bg-primary">
                        <span className="sr-only">Unread</span>
                      </span>
                    ) : null}
                    {n.title}
                  </p>
                  <p className="text-xs text-muted-foreground">{n.body}</p>
                </li>
              ))}
            </ul>
          )}
        </Block>

        <Block title="Recent project updates">
          {projects === undefined ? (
            <ListSkeleton rows={2} />
          ) : updated.length === 0 ? (
            <EmptyState title="No updates yet" />
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
              {updated.map((p) => (
                <li key={p._id}>
                  <Link
                    href={`/citizen/explore/${p._id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted"
                  >
                    <span className="truncate text-sm font-medium">
                      {p.name}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      Updated {formatDate(p.updatedAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Block>
      </div>
    </div>
  );
}