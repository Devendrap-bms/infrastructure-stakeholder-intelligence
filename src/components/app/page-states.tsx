import { AlertTriangle, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 rounded-md border border-dashed border-border px-6 py-12 text-center",
        className,
      )}
    >
      {Icon ? (
        <Icon className="h-8 w-8 text-muted-foreground" aria-hidden />
      ) : null}
      <div className="flex flex-col gap-1">
        <p className="font-heading text-lg font-semibold">{title}</p>
        {description ? (
          <p className="max-w-[48ch] text-sm text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-6 py-10 text-center">
      <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden />
      <div className="flex flex-col gap-1">
        <p className="font-heading text-lg font-semibold">{title}</p>
        {message ? (
          <p className="max-w-[52ch] text-sm text-muted-foreground">
            {message}
          </p>
        ) : null}
      </div>
      {onRetry ? (
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function ListSkeleton({
  rows = 3,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-3", className)} aria-hidden>
      {Array.from({ length: rows }, (_, row) => `skeleton-${row}`).map(
        (key) => (
          <Skeleton key={key} className="h-24 w-full" />
        ),
      )}
    </div>
  );
}

type NoticeTone = "info" | "warning";

/** Inline notice, e.g. to label results as keyword based or sample data. */
export function Notice({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: NoticeTone;
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-md border px-4 py-3 text-sm",
        tone === "warning"
          ? "border-risk-medium/40 bg-risk-medium-soft text-risk-medium"
          : "border-border bg-muted text-foreground",
        className,
      )}
    >
      {title ? <p className="font-medium">{title}</p> : null}
      <div
        className={cn(
          title && "mt-0.5",
          tone === "info" && "text-muted-foreground",
        )}
      >
        {children}
      </div>
    </div>
  );
}