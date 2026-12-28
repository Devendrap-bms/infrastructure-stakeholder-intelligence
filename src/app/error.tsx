"use client";

import { ErrorState } from "@/components/app/page-states";

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const msg = error?.message ?? "";
  const isPermissionError =
    /unauthorized|permission|not authorized|access required|access denied/i.test(
      msg,
    );

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="w-full max-w-lg">
        <ErrorState
          title={
            isPermissionError
              ? "You don't have permission to access this project"
              : "Something went wrong"
          }
          message={
            isPermissionError
              ? "You are only able to view or manage projects and records you created or were explicitly assigned to."
              : "An unexpected error stopped this page from loading. Your data has not been changed."
          }
          onRetry={reset}
        />
      </div>
    </main>
  );
}