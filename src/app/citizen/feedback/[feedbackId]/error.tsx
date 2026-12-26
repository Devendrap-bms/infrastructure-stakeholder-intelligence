"use client";

import { FileX } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/app/page-states";
import { buttonVariants } from "@/components/ui/button";

export default function FeedbackError() {
  return (
    <EmptyState
      icon={FileX}
      title="This feedback could not be found"
      description="It may belong to another account, or the link may be wrong."
      action={
        <Link
          href="/citizen/feedback"
          className={buttonVariants({ variant: "outline" })}
        >
          Back to my feedback
        </Link>
      }
    />
  );
}