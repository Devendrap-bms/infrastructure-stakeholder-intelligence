import Link from "next/link";
import { cn } from "@/lib/utils";

export function StatTile({
  label,
  value,
  hint,
  href,
  tone = "default",
}: {
  label: string;
  value: number | string;
  hint?: string;
  href?: string;
  tone?: "default" | "attention";
}) {
  const body = (
    <div
      className={cn(
        "flex h-full flex-col gap-1 rounded-md border border-border bg-card p-4 transition-colors",
        href && "hover:border-primary/50",
        tone === "attention" && Number(value) > 0 && "border-risk-high/40",
      )}
    >
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="font-heading text-3xl font-semibold tabular-nums">
        {value}
      </span>
      {hint ? (
        <span className="text-xs text-muted-foreground">{hint}</span>
      ) : null}
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full">
      {body}
    </Link>
  ) : (
    body
  );
}