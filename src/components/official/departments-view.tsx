"use client";

import { useMutation, useQuery } from "convex/react";
import { Building2, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field } from "@/components/app/field";
import { EmptyState, ListSkeleton } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/convex-client";
import type { DepartmentRow } from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";

type Draft = {
  id?: DepartmentRow["_id"];
  name: string;
  code: string;
  description: string;
};
const EMPTY: Draft = { name: "", code: "", description: "" };

export function DepartmentsView() {
  const { role } = useOfficialRole();
  const departments = useQuery(api.departments.listDepartments, {}) as
    | DepartmentRow[]
    | undefined;
  const create = useMutation(api.departments.createDepartment);
  const update = useMutation(api.departments.updateDepartment);
  const isAdmin = role === "admin";

  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>(
    {},
  );
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!draft) return;
    const found: typeof errors = {};
    if (draft.name.trim().length < 3) found.name = "Enter a department name.";
    if (!draft.id && !/^[A-Za-z0-9_-]{2,12}$/.test(draft.code.trim()))
      found.code = "Use 2 to 12 letters or numbers, for example PWD.";
    if (draft.description.trim().length < 3)
      found.description = "Add a short description.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      if (draft.id)
        await update({
          departmentId: draft.id,
          name: draft.name.trim(),
          description: draft.description.trim(),
        });
      else
        await create({
          name: draft.name.trim(),
          code: draft.code.trim().toUpperCase(),
          description: draft.description.trim(),
        });
      toast.success(draft.id ? "Department updated." : "Department created.");
      setDraft(null);
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message.replace(/^.*Uncaught Error:\s*/, "")
          : "Could not save.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggle(d: DepartmentRow) {
    try {
      await update({ departmentId: d._id, isActive: !d.isActive });
      toast.success(
        d.isActive ? "Department deactivated." : "Department activated.",
      );
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message.replace(/^.*Uncaught Error:\s*/, "")
          : "Could not change it.",
      );
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <SheetHeader
        title="Departments"
        description={
          isAdmin
            ? "Create departments, then give officials to them from Users and roles."
            : "Departments on the platform."
        }
        meta={[{ label: "Departments", value: departments?.length ?? "…" }]}
        actions={
          isAdmin ? (
            <Button
              onClick={() => {
                setErrors({});
                setDraft(EMPTY);
              }}
            >
              <Plus aria-hidden /> New department
            </Button>
          ) : undefined
        }
      />
      {departments === undefined ? (
        <ListSkeleton />
      ) : departments.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No departments yet"
          description={
            isAdmin
              ? "Create the first department."
              : "An administrator creates departments."
          }
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {departments.map((d) => (
            <li
              key={d._id}
              className="flex flex-col gap-2 rounded-md border border-border bg-card p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{d.name}</span>
                <Badge variant="secondary">{d.code}</Badge>
                {!d.isActive ? <Badge variant="outline">Inactive</Badge> : null}
              </div>
              <p className="text-sm text-muted-foreground">{d.description}</p>
              {isAdmin ? (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setErrors({});
                      setDraft({
                        id: d._id,
                        name: d.name,
                        code: d.code,
                        description: d.description,
                      });
                    }}
                  >
                    Edit
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => toggle(d)}>
                    {d.isActive ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={draft !== null}
        onOpenChange={(o) => !o && !busy && setDraft(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {draft?.id ? "Edit department" : "New department"}
            </DialogTitle>
            <DialogDescription>
              The code identifies the department and cannot be changed later.
            </DialogDescription>
          </DialogHeader>
          {draft ? (
            <div className="flex flex-col gap-4">
              <Field id="dname" label="Name" error={errors.name} required>
                <Input
                  id="dname"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  aria-invalid={!!errors.name}
                  aria-describedby={describedBy("dname", errors.name)}
                />
              </Field>
              <Field id="dcode" label="Code" error={errors.code} required>
                <Input
                  id="dcode"
                  value={draft.code}
                  disabled={!!draft.id}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                  aria-invalid={!!errors.code}
                  aria-describedby={describedBy("dcode", errors.code)}
                />
              </Field>
              <Field
                id="ddesc"
                label="Description"
                error={errors.description}
                required
              >
                <Textarea
                  id="ddesc"
                  rows={3}
                  value={draft.description}
                  onChange={(e) =>
                    setDraft({ ...draft, description: e.target.value })
                  }
                  aria-invalid={!!errors.description}
                  aria-describedby={describedBy("ddesc", errors.description)}
                />
              </Field>
            </div>
          ) : null}
          <DialogFooter>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setDraft(null)}
            >
              Cancel
            </Button>
            <Button disabled={busy} onClick={save}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}