import { cn } from "cn";

export type RiskLevel =
  | "low"
  | "medium"
  | "high"
  | "critical"
  | "INSUFFICIENT_DATA";

const LEVELS: Record<
  Exclude<RiskLevel, "INSUFFICIENT_DATA">,
  { label: string; filled: number; className: string }
> = {
  low: {
    label: "Low",
    filled: 1,
    className: "bg-risk-low-soft text-risk-low",
  },
  medium: {
    label: "Medium",
    filled: 2,
    className: "bg-risk-medium-soft text-risk-medium",
  },
  high: {
    label: "High",
    filled: 3,
    className: "bg-risk-high-soft text-risk-high",
  },
  critical: {
    label: "Critical",
    filled: 4,
    className: "bg-risk-critical-soft text-risk-critical",
  },
};

/**
 * Level is shown three ways (colour, tick meter, text) so it never depends
 * on colour alone. INSUFFICIENT_DATA is hatched and unscored on purpose.
 */
export function RiskLevelBadge({
  level,
  className,
}: {
  level: RiskLevel;
  className?: string;
}) {
  if (level === "INSUFFICIENT_DATA") {
    return (
      <span
        title="There is not enough evidence to score this risk"
        className={cn(
          "hatch-unscored inline-flex h-6 items-center gap-2 rounded-sm border border-dashed border-border bg-muted px-2 text-xs font-medium text-muted-foreground",
          className,
        )}
      >
        Insufficient data
      </span>
    );
  }

  const config = LEVELS[level];

  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-2 rounded-sm px-2 text-xs font-medium",
        config.className,
        className,
      )}
    >
      <span aria-hidden className="flex items-end gap-px">
        {[1, 2, 3, 4].map((tick) => (
          <span
            key={tick}
            className={cn(
              "w-[3px] rounded-[1px] bg-current",
              tick > config.filled && "opacity-25",
            )}
            style={{ height: 4 + tick * 3 }}
          />
        ))}
      </span>
      {config.label}
    </span>
  );
}