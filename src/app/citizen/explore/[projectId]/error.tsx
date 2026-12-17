"use client";

import { FileX } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/app/page-states";
import { buttonVariants } from "@/components/ui/button";

export default function ProjectError() {
  return (
    <EmptyState
      icon={FileX}
      title="This project could not be loaded"
      description="The link may be wrong or the project may no longer be public."
      action={
        <Link
          href="/citizen/explore"
          className={buttonVariants({ variant: "outline" })}
        >
          Back to projects
        </Link>
      }
    />
  );
}