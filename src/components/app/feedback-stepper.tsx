"use client";

import { Check } from "lucide-react";
import { ProgressBar } from "@/components/motion/progress-bar";
import { FEEDBACK_STEPS, feedbackStepIndex } from "@/lib/domain";
import { cn } from "@/lib/utils";

/** Shows where feedback is in the six-step journey. */
export function FeedbackStepper({ status }: { status: string }) {
  const current = feedbackStepIndex(status);
  return (
    <div className="flex flex-col gap-4">
      <ProgressBar
        value={current / (FEEDBACK_STEPS.length - 1)}
        label="Feedback progress"
      />
      <ol className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {FEEDBACK_STEPS.map((step, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li
              key={step.value}
              className="flex gap-2 sm:flex-col"
              aria-current={active ? "step" : undefined}
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                  done && "border-primary bg-primary text-primary-foreground",
                  active && "border-primary text-primary",
                  !done && !active && "border-border text-muted-foreground",
                )}
              >
                {done ? (
                  <Check className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  index + 1
                )}
              </span>
              <span className="flex flex-col">
                <span
                  className={cn(
                    "text-sm font-medium",
                    !done && !active && "text-muted-foreground",
                  )}
                >
                  {step.label}
                </span>
                {active ? (
                  <span className="text-xs text-muted-foreground">
                    {step.description}
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}