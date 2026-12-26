"use client";

import { AuthGate } from "@/components/app/auth-gate";
import { AuthLayout } from "@/components/app/auth-layout";
import { ProfileForm } from "@/components/app/profile-form";

export default function CompleteProfilePage() {
  return (
    <AuthGate allowIncomplete>
      <AuthLayout
        showBack={false}
        title="Complete your profile"
        description="A few details help us show you relevant projects. Completing your profile does not change your access level."
      >
        <ProfileForm mode="complete" />
      </AuthLayout>
    </AuthGate>
  );
}