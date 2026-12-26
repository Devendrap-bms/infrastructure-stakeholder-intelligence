"use client";

import { useParams } from "next/navigation";
import { ProjectFormView } from "@/components/official/project-form-view";
import type { Id } from "../../../../../../convex/_generated/dataModel";

export default function EditProjectPage() {
  const params = useParams<{ projectId: string }>();
  return (
    <ProjectFormView
      mode="edit"
      projectId={params.projectId as Id<"projects">}
    />
  );
}