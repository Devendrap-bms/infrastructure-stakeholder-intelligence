"use client";

import { useMutation, useQuery } from "convex/react";
import { Bell, CheckCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { EmptyState, ListSkeleton } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/convex-client";
import { formatDateTime } from "@/lib/domain";
import { cn } from "@/lib/utils";
import type { Id } from "../../../convex/_generated/dataModel";

type Notification = {
  _id: Id<"notifications">;
  title: string;
  body: string;
  link?: string;
  read: boolean;
  createdAt: number;
};

export default function NotificationsPage() {
  const router = useRouter();
  const notifications = useQuery(api.notifications.listMyNotifications, {}) as
    | Notification[]
    | undefined;
  const markRead = useMutation(api.notifications.markNotificationRead);
  const markAll = useMutation(api.notifications.markAllNotificationsRead);
  const unread = notifications?.filter((n) => !n.read).length ?? 0;

  return (
    <div className="mx-auto flex max-w-3xl flex-col">
      <SheetHeader
        title="Notifications"
        description="Updates about your feedback, and activity on projects you manage."
        meta={[{ label: "Unread", value: unread }]}
        actions={
          <Button
            variant="outline"
            disabled={unread === 0}
            onClick={() => markAll({})}
          >
            <CheckCheck aria-hidden /> Mark all as read
          </Button>
        }
      />
      {notifications === undefined ? (
        <ListSkeleton />
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications yet"
          description="When something needs your attention, it will appear here."
        />
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
          {notifications.map((note) => (
            <li key={note._id}>
              <button
                type="button"
                className={cn(
                  "flex w-full flex-col gap-0.5 px-4 py-3 text-left transition-colors hover:bg-muted",
                  !note.read && "bg-accent/40",
                )}
                onClick={async () => {
                  if (!note.read) await markRead({ notificationId: note._id });
                  if (note.link) router.push(note.link);
                }}
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  {!note.read ? (
                    <span className="h-2 w-2 rounded-full bg-primary">
                      <span className="sr-only">Unread</span>
                    </span>
                  ) : null}
                  {note.title}
                </span>
                <span className="text-sm text-muted-foreground">
                  {note.body}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(note.createdAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}