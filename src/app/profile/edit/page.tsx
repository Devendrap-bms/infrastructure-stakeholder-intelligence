"use client";

import { ProfileForm } from "@/components/app/profile-form";
import { SheetHeader } from "@/components/app/sheet-header";

export default function EditProfilePage() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col">
      <SheetHeader
        title="Edit profile"
        description="Update your details. Role and verification cannot be changed here."
      />
      <div className="rounded-md border border-border bg-card p-4 md:p-6">
        <ProfileForm mode="edit" />
      </div>
    </div>
  );
}