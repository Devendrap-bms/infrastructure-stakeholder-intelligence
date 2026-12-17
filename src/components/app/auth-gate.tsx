"use client";

import { useConvexAuth, useQuery } from "convex/react";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useMemo } from "react";
import { BenchmarkMark } from "@/components/app/brand";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/convex-client";
import { type AppRole, homePathForRole } from "@/lib/nav";

export const HAD_SESSION_KEY = "isi.hadSession";

function readHadSession(): boolean {
  try {
    return window.sessionStorage.getItem(HAD_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function GateScreen({ message }: { message: string }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-6">
      <BenchmarkMark className="h-10 w-10" />
      <div className="flex w-full max-w-xs flex-col gap-3" aria-hidden>
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </div>
      <output className="text-sm text-muted-foreground">{message}</output>
    </div>
  );
}

type AuthGateProps = {
  children: ReactNode;
  /** Roles allowed on this page. Omitted means any signed-in role. */
  allow?: AppRole[];
  /** Used by the profile completion page, which must open for incomplete profiles. */
  allowIncomplete?: boolean;
};

/**
 * Keeps protected content hidden until the session, account status, profile
 * completion and role have all been checked. Convex still enforces permissions.
 */
export function AuthGate({
  children,
  allow,
  allowIncomplete = false,
}: AuthGateProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const status = useQuery(api.users.getRegistrationStatus, {});

  const target = useMemo(() => {
    if (isLoading) return null;
    if (!isAuthenticated) {
      const reason =
        typeof window !== "undefined" && readHadSession()
          ? "&reason=expired"
          : "";
      return `/auth/login?next=${encodeURIComponent(pathname)}${reason}`;
    }
    if (!status || !status.authenticated || !status.profileCreated) return null;
    if (status.isBlocked) return "/auth/blocked";
    if (!status.registrationCompleted && !allowIncomplete)
      return "/complete-profile";
    if (allow && status.role && !allow.includes(status.role as AppRole)) {
      return homePathForRole(status.role);
    }
    return null;
  }, [isLoading, isAuthenticated, status, allow, allowIncomplete, pathname]);

  const ready =
    !isLoading &&
    isAuthenticated &&
    !!status &&
    status.authenticated &&
    status.profileCreated;

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  useEffect(() => {
    if (ready && !target) {
      try {
        window.sessionStorage.setItem(HAD_SESSION_KEY, "1");
      } catch {
        // Ignore storage errors.
      }
    }
  }, [ready, target]);

  if (!ready || target) {
    const message = target
      ? "Redirecting…"
      : isAuthenticated && status && !status.profileCreated
        ? "Setting up your account…"
        : "Checking your session…";
    return <GateScreen message={message} />;
  }

  return <>{children}</>;
}