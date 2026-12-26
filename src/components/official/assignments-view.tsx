"use client";

import { useMutation, useQuery } from "convex/react";
import { UserCog } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { LabeledSelect } from "@/components/app/labeled-select";
import { EmptyState, ListSkeleton, Notice } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { PublicationBadge } from "@/components/official/badges";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/convex-client";
import type { OfficialProject } from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";
import type { Id } from "../../../convex/_generated/dataModel";

type Official = {
  _id: Id<"user">;
  authId: string;
  name: string;
  email: string;
  role: string;
  isBlocked: boolean;
};

export function AssignmentsView() {
  const { role } = useOfficialRole();
  const me = useQuery(api.auth.getUserWithRole, {});
  const projects = useQuery(api.projects.listProjects, {}) as
    | OfficialProject[]
    | undefined;
  const officials = useQuery(
    api.officials.listDepartmentOfficials,
    role === "department_admin" || me?.departmentId
      ? { departmentId: me?.departmentId as Id<"departments"> | undefined }
      : "skip",
  ) as Official[] | undefined;
  const assign = useMutation(api.officials.assignProjectManager);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const managers = useMemo(
    () =>
      (officials ?? []).filter(
        (o) => o.role === "project_manager" && !o.isBlocked,
      ),
    [officials],
  );
  const nameOf = (authId: string) =>
    officials?.find((o) => o.authId === authId)?.name ??
    "A manager outside this list";
  const options = managers.map((m) => ({
    value: m._id as string,
    label: `${m.name} (${m.email})`,
  }));

  async function submit(project: OfficialProject) {
    const userId = choice[project._id];
    if (!userId) return;
    setBusy(project._id);
    try {
      await assign({ projectId: project._id, userId: userId as Id<"user"> });
      toast.success("Project manager updated. They were notified.");
      setChoice((c) => ({ ...c, [project._id]: "" }));
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message.replace(/^.*Uncaught Error:\s*/, "")
          : "Could not assign.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <SheetHeader
        title="Project assignments"
        description="Choose which project manager is responsible for each project in your department."
        meta={[
          { label: "Projects", value: projects?.length ?? "…" },
          { label: "Managers", value: officials ? managers.length : "…" },
        ]}
      />
      {officials && managers.length === 0 ? (
        <Notice tone="warning" title="No project managers in this department">
          An administrator needs to give project managers to this department
          before projects can be assigned.
        </Notice>
      ) : null}
      {projects === undefined || officials === undefined ? (
        <ListSkeleton />
      ) : projects.length === 0 ? (
        <EmptyState icon={UserCog} title="No projects to assign" />
      ) : (
        <ul className="flex flex-col gap-3">
          {projects.map((p) => (
            <li
              key={p._id}
              className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 md:flex-row md:items-center md:justify-between"
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {p.name} <PublicationBadge status={p.publicationStatus} />
                </p>
                <p className="text-xs text-muted-foreground">
                  Managed by {nameOf(p.ownerId)}
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="w-full sm:w-72">
                  <LabeledSelect
                    value={choice[p._id] ?? ""}
                    onValueChange={(v) =>
                      setChoice((c) => ({ ...c, [p._id]: v }))
                    }
                    options={options}
                    placeholder="Choose a manager"
                    disabled={managers.length === 0}
                  />
                </div>
                <Button
                  disabled={!choice[p._id] || busy === p._id}
                  onClick={() => submit(p)}
                >
                  {busy === p._id ? "Assigning…" : "Assign"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}