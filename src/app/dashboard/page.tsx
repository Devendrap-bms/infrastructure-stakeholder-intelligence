"use client";

import { useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ListSkeleton } from "@/components/app/page-states";
import { api } from "@/lib/convex-client";
import { homePathForRole } from "@/lib/nav";

// Old address. Officials now have a dashboard under their own role URL.
export default function LegacyDashboardRedirect() {
  const router = useRouter();
  const status = useQuery(api.users.getRegistrationStatus, {});
  useEffect(() => {
    if (status?.role) router.replace(homePathForRole(status.role));
  }, [status, router]);
  return <ListSkeleton rows={2} />;
}