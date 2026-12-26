"use client";

import { useQuery } from "convex/react";
import { ScrollText } from "lucide-react";
import { useState } from "react";
import { LabeledSelect } from "@/components/app/labeled-select";
import { EmptyState, ListSkeleton } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/convex-client";
import { formatDateTime } from "@/lib/domain";
import type { AuditRow } from "@/lib/official-types";

const ALL = "all";
const ENTITY_OPTIONS = [
  { value: ALL, label: "All activity" },
  { value: "project", label: "Projects" },
  { value: "user", label: "Users" },
  { value: "citizen_feedback", label: "Feedback" },
  { value: "password_reset_request", label: "Password resets" },
];

export function AuditLogsView() {
  const [entity, setEntity] = useState(ALL);
  const rows = useQuery(api.audit.listAuditLogs, {
    limit: 200,
    entityType: entity === ALL ? undefined : entity,
  }) as AuditRow[] | undefined;

  return (
    <div className="flex flex-col gap-4">
      <SheetHeader
        title="Audit logs"
        description="Who did what, newest first. Entries cannot be edited or removed from this page."
        meta={[{ label: "Showing", value: rows?.length ?? "…" }]}
      />
      <div className="max-w-xs">
        <LabeledSelect
          value={entity}
          onValueChange={setEntity}
          options={ENTITY_OPTIONS}
        />
      </div>
      {rows === undefined ? (
        <ListSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No entries"
          description="Actions such as publishing, role changes and identity lookups are recorded here."
        />
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
          {rows.map((r) => (
            <li key={r._id} className="flex flex-col gap-1 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{r.action}</Badge>
                <span className="text-sm">{r.summary}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                {r.actorName ?? "Unknown user"} ({r.actorRole.replace("_", " ")}
                ) · {formatDateTime(r.createdAt)} · {r.entityType}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}