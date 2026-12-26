"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { describedBy, Field } from "@/components/app/field";
import { LabeledSelect } from "@/components/app/labeled-select";
import { ListSkeleton, Notice } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/convex-client";
import { INDIAN_STATES, PROJECT_CATEGORIES, PROJECT_TYPES } from "@/lib/domain";
import type { OfficialProject } from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";
import type { Id } from "../../../convex/_generated/dataModel";

const NONE = "none";
const STATE_OPTIONS = INDIAN_STATES.map((s) => ({ value: s, label: s }));
const CATEGORY_OPTIONS = PROJECT_CATEGORIES.map((c) => ({
  value: c,
  label: c,
}));
const TYPE_OPTIONS = [
  { value: NONE, label: "Not specified" },
  ...PROJECT_TYPES.map((c) => ({ value: c, label: c })),
];

const toDateInput = (ms: number | null | undefined) =>
  ms ? new Date(ms).toISOString().slice(0, 10) : "";
const fromDateInput = (value: string) =>
  new Date(`${value}T00:00:00Z`).getTime();

type Errors = Partial<
  Record<
    "name" | "description" | "lat" | "lng" | "startDate" | "endDate" | "budget",
    string
  >
>;

export function ProjectFormView({
  mode,
  projectId,
}: {
  mode: "create" | "edit";
  projectId?: Id<"projects">;
}) {
  const router = useRouter();
  const { base } = useOfficialRole();
  const me = useQuery(api.auth.getUserWithRole, {});
  const existing = useQuery(
    api.projects.getProject,
    mode === "edit" && projectId ? { projectId } : "skip",
  ) as OfficialProject | null | undefined;
  const createProject = useMutation(api.projects.createProject);
  const updateProject = useMutation(api.projects.updateProject);
  const assignDepartment = useMutation(api.projects.assignProjectToDepartment);

  const [loaded, setLoaded] = useState(mode === "create");
  const [f, setF] = useState({
    name: "",
    description: "",
    category: "",
    projectType: NONE,
    objectives: "",
    state: "",
    district: "",
    city: "",
    address: "",
    lat: "",
    lng: "",
    budget: "",
    showBudget: false,
    startDate: "",
    endDate: "",
    benefits: "",
    communities: "",
    stakeholders: "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const set = (key: keyof typeof f) => (value: string | boolean) =>
    setF((prev) => ({ ...prev, [key]: value }));

  useEffect(() => {
    if (mode !== "edit" || !existing || loaded) return;
    setF({
      name: existing.name,
      description: existing.description,
      category: existing.category ?? "",
      projectType: existing.projectType ?? NONE,
      objectives: existing.objectives ?? "",
      state: existing.state ?? "",
      district: existing.district ?? "",
      city: existing.city ?? "",
      address: existing.location.address ?? "",
      lat: String(existing.location.lat),
      lng: String(existing.location.lng),
      budget:
        existing.estimatedBudget != null
          ? String(existing.estimatedBudget)
          : "",
      showBudget: existing.showBudgetPublicly ?? false,
      startDate: toDateInput(existing.startDate),
      endDate: toDateInput(existing.expectedEndDate),
      benefits: existing.expectedBenefits ?? "",
      communities: existing.affectedCommunities ?? "",
      stakeholders: existing.stakeholders ?? "",
    });
    setLoaded(true);
  }, [mode, existing, loaded]);

  if (mode === "edit" && existing === undefined)
    return <ListSkeleton rows={4} />;
  if (mode === "edit" && existing === null) {
    return (
      <Notice tone="warning" title="Project not found">
        It may not exist, or you may not have access to it.
      </Notice>
    );
  }
  if (!loaded) return <ListSkeleton rows={4} />;

  function validate(): Errors {
    const e: Errors = {};
    if (f.name.trim().length < 3)
      e.name = "Enter a project title (at least 3 characters).";
    if (f.description.trim().length < 1) e.description = "Add a description.";
    const lat = Number(f.lat);
    const lng = Number(f.lng);
    if (f.lat.trim() === "" || !Number.isFinite(lat) || lat < -90 || lat > 90)
      e.lat = "Latitude must be between -90 and 90.";
    if (f.lng.trim() === "" || !Number.isFinite(lng) || lng < -180 || lng > 180)
      e.lng = "Longitude must be between -180 and 180.";
    if (!f.startDate) e.startDate = "Choose the proposed start date.";
    if (
      f.endDate &&
      f.startDate &&
      fromDateInput(f.endDate) < fromDateInput(f.startDate)
    ) {
      e.endDate = "Completion cannot be before the start date.";
    }
    if (
      f.budget.trim() &&
      (!Number.isFinite(Number(f.budget)) || Number(f.budget) < 0)
    )
      e.budget = "Enter a valid amount.";
    return e;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) {
      toast.error("Check the highlighted fields.");
      return;
    }
    setSubmitting(true);
    const details = {
      category: f.category || undefined,
      projectType: f.projectType === NONE ? undefined : f.projectType,
      objectives: f.objectives,
      estimatedBudget: f.budget.trim() ? Number(f.budget) : undefined,
      showBudgetPublicly: f.showBudget,
      expectedBenefits: f.benefits,
      affectedCommunities: f.communities,
      stakeholders: f.stakeholders,
      state: f.state || undefined,
      district: f.district,
      city: f.city,
    };
    const common = {
      name: f.name.trim(),
      description: f.description.trim(),
      location: {
        lat: Number(f.lat),
        lng: Number(f.lng),
        address: f.address.trim() || undefined,
      },
      startDate: fromDateInput(f.startDate),
      expectedEndDate: f.endDate ? fromDateInput(f.endDate) : null,
    };
    try {
      if (mode === "create") {
        const id = await createProject({ ...common, ...details });
        if (me?.departmentId) {
          // Link the project to the creator's department so department admins can see it
          await assignDepartment({
            projectId: id,
            departmentId: me.departmentId as Id<"departments">,
          }).catch(() => undefined);
        }
        toast.success("Saved as a draft. It is private until you publish it.");
        router.replace(`${base}/projects/${id}`);
      } else if (projectId) {
        await updateProject({ projectId, ...common, ...details });
        toast.success("Changes saved.");
        router.replace(`${base}/projects/${projectId}`);
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message.replace(/^.*Uncaught Error:\s*/, "")
          : "Could not save the project.",
      );
      setSubmitting(false);
    }
  }

  const published = existing?.publicationStatus === "published";

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mx-auto flex max-w-3xl flex-col gap-6"
    >
      <SheetHeader
        title={mode === "create" ? "New project" : "Edit project"}
        description={
          mode === "create"
            ? "Saving creates a private draft. Nothing is public until you publish it."
            : published
              ? "This project is published. Changes go live when you save, so keep the required details filled in."
              : "Changes stay private until the project is published."
        }
      />

      <fieldset className="flex flex-col gap-4 rounded-md border border-border bg-card p-4 md:p-6">
        <legend className="px-1 text-base font-semibold">
          Basic information
        </legend>
        <Field id="name" label="Project title" error={errors.name} required>
          <Input
            id="name"
            value={f.name}
            onChange={(e) => set("name")(e.target.value)}
            aria-invalid={!!errors.name}
            aria-describedby={describedBy("name", errors.name)}
          />
        </Field>
        <Field
          id="description"
          label="Description"
          error={errors.description}
          hint="At least 20 characters are needed to publish."
          required
        >
          <Textarea
            id="description"
            rows={4}
            value={f.description}
            onChange={(e) => set("description")(e.target.value)}
            aria-invalid={!!errors.description}
            aria-describedby={describedBy(
              "description",
              errors.description,
              "hint",
            )}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="category" label="Category" hint="Needed to publish.">
            <LabeledSelect
              value={f.category}
              onValueChange={set("category")}
              options={CATEGORY_OPTIONS}
              placeholder="Choose a category"
            />
          </Field>
          <Field id="type" label="Project type">
            <LabeledSelect
              value={f.projectType}
              onValueChange={set("projectType")}
              options={TYPE_OPTIONS}
            />
          </Field>
        </div>
        <Field id="objectives" label="Objectives">
          <Textarea
            id="objectives"
            rows={3}
            value={f.objectives}
            onChange={(e) => set("objectives")(e.target.value)}
          />
        </Field>
      </fieldset>

      <fieldset className="flex flex-col gap-4 rounded-md border border-border bg-card p-4 md:p-6">
        <legend className="px-1 text-base font-semibold">Location</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="state" label="State" hint="Needed to publish.">
            <LabeledSelect
              value={f.state}
              onValueChange={set("state")}
              options={STATE_OPTIONS}
              placeholder="Choose state"
            />
          </Field>
          <Field id="district" label="District" hint="Needed to publish.">
            <Input
              id="district"
              value={f.district}
              onChange={(e) => set("district")(e.target.value)}
              aria-describedby="district-hint"
            />
          </Field>
          <Field id="city" label="City or locality">
            <Input
              id="city"
              value={f.city}
              onChange={(e) => set("city")(e.target.value)}
            />
          </Field>
        </div>
        <Field id="address" label="Site address">
          <Input
            id="address"
            value={f.address}
            onChange={(e) => set("address")(e.target.value)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="lat"
            label="Latitude"
            error={errors.lat}
            hint="Decimal degrees, for example 12.9716."
            required
          >
            <Input
              id="lat"
              inputMode="decimal"
              value={f.lat}
              onChange={(e) => set("lat")(e.target.value)}
              aria-invalid={!!errors.lat}
              aria-describedby={describedBy("lat", errors.lat, "hint")}
            />
          </Field>
          <Field
            id="lng"
            label="Longitude"
            error={errors.lng}
            hint="Decimal degrees, for example 77.5946."
            required
          >
            <Input
              id="lng"
              inputMode="decimal"
              value={f.lng}
              onChange={(e) => set("lng")(e.target.value)}
              aria-invalid={!!errors.lng}
              aria-describedby={describedBy("lng", errors.lng, "hint")}
            />
          </Field>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4 rounded-md border border-border bg-card p-4 md:p-6">
        <legend className="px-1 text-base font-semibold">
          Project information
        </legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="startDate"
            label="Proposed start date"
            error={errors.startDate}
            required
          >
            <Input
              id="startDate"
              type="date"
              value={f.startDate}
              onChange={(e) => set("startDate")(e.target.value)}
              aria-invalid={!!errors.startDate}
              aria-describedby={describedBy("startDate", errors.startDate)}
            />
          </Field>
          <Field
            id="endDate"
            label="Expected completion"
            error={errors.endDate}
          >
            <Input
              id="endDate"
              type="date"
              value={f.endDate}
              onChange={(e) => set("endDate")(e.target.value)}
              aria-invalid={!!errors.endDate}
              aria-describedby={describedBy("endDate", errors.endDate)}
            />
          </Field>
        </div>
        <Field id="budget" label="Estimated budget (INR)" error={errors.budget}>
          <Input
            id="budget"
            inputMode="numeric"
            value={f.budget}
            onChange={(e) => set("budget")(e.target.value)}
            aria-invalid={!!errors.budget}
            aria-describedby={describedBy("budget", errors.budget)}
          />
        </Field>
        <div className="flex items-start gap-2">
          <input
            id="showBudget"
            type="checkbox"
            className="mt-1 h-4 w-4 accent-primary"
            checked={f.showBudget}
            onChange={(e) => set("showBudget")(e.target.checked)}
          />
          <label htmlFor="showBudget" className="text-sm">
            Show the budget to citizens. Keep this off until the budget is
            publicly approved.
          </label>
        </div>
        <Field id="benefits" label="Expected benefits">
          <Textarea
            id="benefits"
            rows={3}
            value={f.benefits}
            onChange={(e) => set("benefits")(e.target.value)}
          />
        </Field>
        <Field id="communities" label="Affected communities">
          <Textarea
            id="communities"
            rows={2}
            value={f.communities}
            onChange={(e) => set("communities")(e.target.value)}
          />
        </Field>
        <Field
          id="stakeholders"
          label="Stakeholders"
          hint="Internal note. Not shown to citizens."
        >
          <Textarea
            id="stakeholders"
            rows={2}
            value={f.stakeholders}
            onChange={(e) => set("stakeholders")(e.target.value)}
            aria-describedby="stakeholders-hint"
          />
        </Field>
      </fieldset>

      <Notice title="Documents">
        Supporting documents (DPR, EIA, feasibility and technical reports,
        approvals) are uploaded from the project page after you save. Each one
        is internal by default, and you choose which are public.
      </Notice>

      <div className="flex gap-2">
        <Button type="submit" size="lg" disabled={submitting}>
          {submitting
            ? "Saving…"
            : mode === "create"
              ? "Save as draft"
              : "Save changes"}
        </Button>
        <Link
          href={
            mode === "edit" && projectId
              ? `${base}/projects/${projectId}`
              : `${base}/projects`
          }
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}