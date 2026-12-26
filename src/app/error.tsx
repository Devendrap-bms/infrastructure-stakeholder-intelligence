"use client";

import { ErrorState } from "@/components/app/page-states";

export default function GlobalRouteError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="w-full max-w-lg">
        <ErrorState
          title="Something went wrong"
          message="An unexpected error stopped this page from loading. Your data has not been changed."
          onRetry={reset}
        />
      </div>
    </main>
  );
}