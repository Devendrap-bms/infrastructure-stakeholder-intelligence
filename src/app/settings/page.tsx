"use client";

import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { HAD_SESSION_KEY } from "@/components/app/auth-gate";
import { LabeledSelect } from "@/components/app/labeled-select";
import { useLanguage } from "@/components/app/language-provider";
import { SheetHeader } from "@/components/app/sheet-header";
import { ThemeSelector } from "@/components/app/theme-toggle";
import { Button } from "@/components/ui/button";
import { useAuthClient } from "@/hooks/use-auth-client";
import { api } from "@/lib/convex-client";
import { isAppLanguage, LANGUAGE_SELECT_OPTIONS } from "@/lib/domain";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 md:p-6">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const { signOut } = useAuthClient();
  const { language, setLanguage } = useLanguage();
  const profile = useQuery(api.profile.getMyProfile, {});
  const setPreferred = useMutation(api.profile.setPreferredLanguage);

  async function changeLanguage(value: string) {
    if (!isAppLanguage(value)) return;
    setLanguage(value);
    try {
      await setPreferred({ preferredLanguage: value });
      toast.success("Language preference saved.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not save your preference.",
      );
    }
  }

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
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <SheetHeader
        title="Settings"
        description="Appearance, language and session."
      />
      <Section
        title="Theme"
        description="Choose how the platform looks. System follows your device."
      >
        <ThemeSelector />
      </Section>
      <Section
        title="Preferred language"
        description="Default for feedback and questions. You can still pick another language each time."
      >
        <div className="max-w-xs">
          <LabeledSelect
            value={profile?.preferredLanguage ?? language}
            onValueChange={changeLanguage}
            options={LANGUAGE_SELECT_OPTIONS}
            disabled={profile === undefined}
          />
        </div>
      </Section>
      <Section
        title="Session"
        description="For your security you are signed out after 3 hours without activity. This policy is proposed and may change."
      >
        <div>
          <Button variant="outline" onClick={handleSignOut}>
            Sign out
          </Button>
        </div>
      </Section>
    </div>
  );
}