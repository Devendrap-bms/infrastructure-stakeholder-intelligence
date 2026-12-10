"use client";
import * as React from "react";
import { cn } from "cn";

const textareaVariants = cn(
  "flex w-full rounded-lg border bg-background px-3 py-2 text-sm transition-colors",
  "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
  "disabled:cursor-not-allowed disabled:opacity-50"
);

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(textareaVariants, className)}
      {...props}
    />
  );
}

export { Textarea };