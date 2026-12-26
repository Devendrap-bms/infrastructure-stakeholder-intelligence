import { cn } from "cn";
import { Flag } from "lucide-react";

/**
 * Marks an item whose outcome only an authorised official can decide.
 * Shape (dashed outline and flag) carries the meaning, not colour.
 */
export function DecisionMarker({
  label = "Official decision needed",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-sm border border-dashed border-primary px-2 text-xs font-medium text-primary",
        className,
      )}
    >
      <Flag className="h-3.5 w-3.5" aria-hidden />
      {label}
    </span>
  );
}