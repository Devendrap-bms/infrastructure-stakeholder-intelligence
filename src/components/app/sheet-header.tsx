import { cn } from "cn";
import type { ReactNode } from "react";

export type SheetMeta = {
  label: string;
  value: ReactNode;
};

type SheetHeaderProps = {
  title: string;
  description?: string;
  /** Up to four facts about this page's subject, shown in the title block. */
  meta?: SheetMeta[];
  actions?: ReactNode;
  className?: string;
};

/**
 * Page header laid out like the title block on a drawing sheet:
 * what this sheet is on the left, the facts that identify it on the right.
 */
export function SheetHeader({
  title,
  description,
  meta,
  actions,
  className,
}: SheetHeaderProps) {
  const cells = (meta ?? []).slice(0, 4);

  return (
    <header
      className={cn(
        "mb-6 overflow-hidden rounded-md border border-border border-t-2 border-t-primary bg-card md:grid md:grid-cols-[minmax(0,1fr)_auto]",
        className,
      )}
    >
      <div className="flex flex-col gap-3 p-4 md:p-5">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold leading-tight">{title}</h1>
          {description ? (
            <p className="max-w-[65ch] text-sm text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
      {cells.length > 0 ? (
        <dl className="grid grid-cols-2 border-t border-border md:min-w-80 md:border-t-0 md:border-l">
          {cells.map((cell, index) => (
            <div
              key={cell.label}
              className={cn(
                "flex flex-col gap-0.5 p-3 md:px-4",
                index % 2 === 1 && "border-l border-border",
                index >= 2 && "border-t border-border",
              )}
            >
              <dt className="text-xs text-muted-foreground">{cell.label}</dt>
              <dd className="text-sm font-medium tabular-nums">{cell.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </header>
  );
}