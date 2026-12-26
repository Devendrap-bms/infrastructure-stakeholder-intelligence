import { cn } from "cn";
import { Cpu, ListChecks } from "lucide-react";

export type ClassificationMethod = "keyword" | "ml_model";

/**
 * States how a result was produced, using the backend's own `method` value.
 * Keyword rules are never presented as a trained model.
 */
export function MethodBadge({
  method,
  className,
}: {
  method: ClassificationMethod;
  className?: string;
}) {
  if (method === "ml_model") {
    return (
      <span
        title="Produced by a trained model"
        className={cn(
          "inline-flex h-6 items-center gap-1.5 rounded-sm border border-primary/40 bg-primary/5 px-2 text-xs font-medium text-primary",
          className,
        )}
      >
        <Cpu className="h-3.5 w-3.5" aria-hidden />
        Trained model
      </span>
    );
  }

  return (
    <span
      title="Produced by keyword rules. This is not a trained model."
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-sm border border-dashed border-border px-2 text-xs font-medium text-muted-foreground",
        className,
      )}
    >
      <ListChecks className="h-3.5 w-3.5" aria-hidden />
      Keyword rules
    </span>
  );
}