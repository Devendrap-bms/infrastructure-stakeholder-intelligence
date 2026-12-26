"use client";

import { useQuery } from "convex/react";
import { Printer } from "lucide-react";
import { ListSkeleton } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { PrioritizationView } from "@/components/official/prioritization-view";
import { StatTile } from "@/components/official/stat-tile";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/convex-client";
import type { OfficialOverview } from "@/lib/official-types";

export function ReportsView() {
  const overview = useQuery(api.officials.getOfficialOverview, {}) as
    | OfficialOverview
    | undefined;
  if (overview === undefined) return <ListSkeleton />;
  const { projects, feedback } = overview;

  return (
    <div className="flex flex-col gap-6">
      <SheetHeader
        title="Reports"
        description="A summary you can print or save as PDF from your browser."
        meta={[
          { label: "Projects", value: projects.total },
          { label: "Published", value: projects.published },
          { label: "Feedback", value: feedback.total },
          { label: "Pending review", value: feedback.awaitingReview },
        ]}
        actions={
          <Button variant="outline" onClick={() => window.print()}>
            <Printer aria-hidden /> Print or save as PDF
          </Button>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Draft" value={projects.draft} />
        <StatTile label="Planned" value={projects.planned} />
        <StatTile label="Published" value={projects.published} />
        <StatTile label="Unclassified feedback" value={feedback.unclassified} />
      </div>
      <PrioritizationView title="Priority ranking" />
    </div>
  );
}