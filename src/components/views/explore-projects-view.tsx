"use client";

import { useQuery } from "convex/react";
import { Search, SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import { LabeledSelect } from "@/components/app/labeled-select";
import { EmptyState, ListSkeleton } from "@/components/app/page-states";
import { ProjectCard } from "@/components/app/project-card";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/convex-client";
import type { PublicProject } from "@/lib/types";

const ALL = "all";
const DAY = 24 * 60 * 60 * 1000;

const PERIODS = [
  { value: ALL, label: "Any time" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "365", label: "Last year" },
];

function options(values: (string | null)[], allLabel: string) {
  const unique = [...new Set(values.filter((v): v is string => !!v))].sort(
    (a, b) => a.localeCompare(b),
  );
  return [
    { value: ALL, label: allLabel },
    ...unique.map((v) => ({ value: v, label: v })),
  ];
}

export function ExploreProjectsView({ base }: { base: string }) {
  const projects = useQuery(api.projects.listPublishedProjects, {}) as
    | PublicProject[]
    | undefined;
  const [search, setSearch] = useState("");
  const [state, setState] = useState(ALL);
  const [district, setDistrict] = useState(ALL);
  const [category, setCategory] = useState(ALL);
  const [projectType, setProjectType] = useState(ALL);
  const [department, setDepartment] = useState(ALL);
  const [period, setPeriod] = useState(ALL);

  const choices = useMemo(() => {
    const list = projects ?? [];
    return {
      states: options(
        list.map((p) => p.state),
        "All states",
      ),
      districts: options(
        list
          .filter((p) => state === ALL || p.state === state)
          .map((p) => p.district),
        "All districts",
      ),
      categories: options(
        list.map((p) => p.category),
        "All categories",
      ),
      types: options(
        list.map((p) => p.projectType),
        "All project types",
      ),
      departments: options(
        list.map((p) => p.departmentName),
        "All departments",
      ),
    };
  }, [projects, state]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const now = Date.now();
    return (projects ?? [])
      .filter((p) => {
        if (
          needle &&
          !`${p.name} ${p.description} ${p.category ?? ""}`
            .toLowerCase()
            .includes(needle)
        )
          return false;
        if (state !== ALL && p.state !== state) return false;
        if (district !== ALL && p.district !== district) return false;
        if (category !== ALL && p.category !== category) return false;
        if (projectType !== ALL && p.projectType !== projectType) return false;
        if (department !== ALL && p.departmentName !== department) return false;
        if (
          period !== ALL &&
          (p.publishedAt ?? p.updatedAt) < now - Number(period) * DAY
        )
          return false;
        return true;
      })
      .sort(
        (a, b) =>
          (b.publishedAt ?? b.updatedAt) - (a.publishedAt ?? a.updatedAt),
      );
  }, [
    projects,
    search,
    state,
    district,
    category,
    projectType,
    department,
    period,
  ]);

  const hasFilters =
    search ||
    [state, district, category, projectType, department, period].some(
      (v) => v !== ALL,
    );

  function clear() {
    setSearch("");
    setState(ALL);
    setDistrict(ALL);
    setCategory(ALL);
    setProjectType(ALL);
    setDepartment(ALL);
    setPeriod(ALL);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-3xl font-semibold">
          Explore projects
        </h1>
        <p className="max-w-[60ch] text-muted-foreground">
          Infrastructure projects that departments have published for public
          view. Open a project to read the details, share feedback or ask a
          question.
        </p>
      </div>

      <section
        aria-label="Filters"
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4"
      >
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search projects by title or keyword"
            placeholder="Search by title or keyword"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <LabeledSelect
            value={state}
            onValueChange={(v) => {
              setState(v);
              setDistrict(ALL);
            }}
            options={choices.states}
          />
          <LabeledSelect
            value={district}
            onValueChange={setDistrict}
            options={choices.districts}
          />
          <LabeledSelect
            value={category}
            onValueChange={setCategory}
            options={choices.categories}
          />
          <LabeledSelect
            value={projectType}
            onValueChange={setProjectType}
            options={choices.types}
          />
          <LabeledSelect
            value={department}
            onValueChange={setDepartment}
            options={choices.departments}
          />
          <LabeledSelect
            value={period}
            onValueChange={setPeriod}
            options={PERIODS}
          />
        </div>
        {hasFilters ? (
          <div>
            <Button variant="ghost" size="sm" onClick={clear}>
              Clear filters
            </Button>
          </div>
        ) : null}
      </section>

      {projects === undefined ? (
        <ListSkeleton rows={3} />
      ) : projects.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No projects are published yet"
          description="When a department publishes a project it will appear here."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No projects match these filters"
          description="Try a different keyword or clear some filters."
          action={
            <Button variant="outline" onClick={clear}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            Showing {filtered.length} of {projects.length} projects
          </p>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((project, index) => (
              <li key={project._id}>
                <Reveal
                  delay={Math.min(index, 5) * 0.04}
                  y={10}
                  className="h-full"
                >
                  <ProjectCard project={project} basePath={base} />
                </Reveal>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}