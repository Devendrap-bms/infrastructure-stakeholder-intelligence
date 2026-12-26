"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { EmptyState } from "@/components/app/page-states";
import { QaConversation } from "@/components/app/qa-conversation";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/convex-client";
import type { PublicProject } from "@/lib/types";
import type { Id } from "../../../../../../convex/_generated/dataModel";

export default function ProjectQaPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId as Id<"projects">;
  const project = useQuery(api.projects.getPublishedProject, { projectId }) as
    | PublicProject
    | null
    | undefined;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={`/citizen/explore/${projectId}`}
          className="w-fit text-sm text-muted-foreground hover:text-foreground"
        >
          ← {project?.name ?? "Back to project"}
        </Link>
        <h1 className="font-heading text-3xl font-semibold">
          Ask about this project
        </h1>
        <p className="text-muted-foreground">
          Ask in English, Telugu, Telugu in English letters, Kannada or Kannada
          in English letters.
        </p>
      </div>
      {project === null ? (
        <EmptyState
          title="Questions are only open for published projects"
          action={
            <Link
              href="/citizen/explore"
              className={buttonVariants({ variant: "outline" })}
            >
              Back to projects
            </Link>
          }
        />
      ) : (
        <QaConversation projectId={projectId} />
      )}
    </div>
  );
}