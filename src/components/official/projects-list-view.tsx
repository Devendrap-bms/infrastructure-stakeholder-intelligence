"use client";

import { useQuery } from "convex/react";
import { FolderKanban, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { LabeledSelect } from "@/components/app/labeled-select";
import { EmptyState, ListSkeleton } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { LifecycleBadge, PublicationBadge } from "@/components/official/badges";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/convex-client";
import { formatDate, placeLine } from "@/lib/domain";
import type { OfficialProject } from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";

const ALL = "all";
const FILTERS = [
  { value: ALL, label: "All stages" },
  { value: "draft", label: "Draft" },
  { value: "planned", label: "Planned" },
  { value: "published", label: "Published" },
  { value: "unpublished", label: "Unpublished" },
];

const TITLES = {
  project_manager: ["My projects", "Projects you own or work on."],
  department_admin: [
    "Department projects",
    "Every project in your department.",
  ],
  analyst: [
    "Projects",
    "Projects you can review. Analysts cannot change them.",
  ],
  admin: ["Project oversight", "Every project on the platform."],
  citizen: ["Projects", ""],
} as const;

export function ProjectsListView() {
  const { role, base } = useOfficialRole();
  const projects = useQuery(api.projects.listProjects, {}) as
    | OfficialProject[]
    | undefined;
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState(ALL);

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (projects ?? [])
      .filter(
        (p) =>
          (stage === ALL || p.publicationStatus === stage) &&
          (!needle ||
            `${p.name} ${p.category ?? ""} ${p.district ?? ""}`
              .toLowerCase()
              .includes(needle)),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [projects, search, stage]);

  const canCreate = role === "project_manager" || role === "admin";
  const [title, description] = TITLES[role];

  return (
    <div className="flex flex-col">
      <SheetHeader
        title={title}
        description={description}
        meta={[{ label: "Projects", value: projects?.length ?? "…" }]}
        actions={
          canCreate ? (
            <Link href={`${base}/projects/new`} className={buttonVariants()}>
              <Plus aria-hidden /> New project
            </Link>
          ) : undefined
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_14rem]">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search projects"
            placeholder="Search by name, category or district"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <LabeledSelect
          value={stage}
          onValueChange={setStage}
          options={FILTERS}
        />
      </div>

      {projects === undefined ? (
        <ListSkeleton />
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects yet"
          description={
            canCreate
              ? "Create your first project to get started."
              : "Projects you can access will appear here."
          }
          action={
            canCreate ? (
              <Link href={`${base}/projects/new`} className={buttonVariants()}>
                New project
              </Link>
            ) : undefined
          }
        />
      ) : shown.length === 0 ? (
        <EmptyState
          title="No projects match"
          description="Try another search or stage."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((p) => (
            <li key={p._id}>
              <Link
                href={`${base}/projects/${p._id}`}
                className="flex flex-col gap-2 rounded-md border border-border bg-card p-4 transition-colors hover:border-primary/50"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{p.name}</span>
                  <PublicationBadge status={p.publicationStatus} />
                  <LifecycleBadge status={p.status} />
                </div>
                <p className="line-clamp-2 text-sm text-muted-foreground">
                  {p.description}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[p.category, placeLine([p.city, p.district, p.state])]
                    .filter(Boolean)
                    .join(" · ") || "Details incomplete"}
                  {" · "}Updated {formatDate(p.updatedAt)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}