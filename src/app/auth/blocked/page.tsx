"use client";

import { ShieldOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { HAD_SESSION_KEY } from "@/components/app/auth-gate";
import { AuthLayout } from "@/components/app/auth-layout";
import { Button } from "@/components/ui/button";
import { useAuthClient } from "@/hooks/use-auth-client";
import { SUPPORT_EMAIL } from "@/lib/site-config";

export default function BlockedPage() {
  const router = useRouter();
  const { signOut } = useAuthClient();

  async function handleSignOut() {
    try {
      window.sessionStorage.removeItem(HAD_SESSION_KEY);
    } catch {
      // Ignore storage errors.
    }
    await signOut();
    router.replace("/");
  }

  return (
    <AuthLayout showBack={false} title="This account is blocked">
      <div className="flex flex-col items-start gap-4">
        <ShieldOff className="h-8 w-8 text-destructive" aria-hidden />
        <p className="text-sm text-muted-foreground">
          An administrator has blocked access for this account, so protected
          pages are not available. If you think this is a mistake, contact the
          platform administrator
          {SUPPORT_EMAIL ? ` at ${SUPPORT_EMAIL}` : ""}.
        </p>
        <Button variant="outline" onClick={handleSignOut}>
          Sign out
        </Button>
      </div>
    </AuthLayout>
  );
}