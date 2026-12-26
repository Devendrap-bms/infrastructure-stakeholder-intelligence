"use client";

import { motion, useReducedMotion } from "motion/react";

/** Horizontal bar that grows to `value` (0 to 1) when it first appears. */
export function ProgressBar({
  value,
  label,
}: {
  value: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const pct = Math.round(Math.min(Math.max(value, 0), 1) * 100);
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      tabIndex={-1}
    >
      <motion.div
        className="h-full rounded-full bg-primary"
        initial={reduce ? false : { width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}