"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { toast } from "sonner";
import { ListSkeleton, Notice } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/convex-client";
import { isAppLanguage, LANGUAGE_NAMES, placeLine } from "@/lib/domain";
import { type AppRole, ROLE_LABELS } from "@/lib/nav";
import { useAreaBase } from "@/lib/use-area-base";

function Row({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-border py-3 last:border-b-0 sm:flex-row sm:gap-6">
      <dt className="w-44 shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value || "Not provided"}</dd>
    </div>
  );
}

export default function ProfilePage() {
  const base = useAreaBase();
  const profile = useQuery(api.profile.getMyProfile, {});
  const cancelRequest = useMutation(api.profile.cancelOfficialRoleRequest);
  if (profile === undefined) return <ListSkeleton rows={3} />;
  if (profile === null) return null;
  const isOfficial = profile.role !== "citizen";

  return (
    <div className="mx-auto flex max-w-3xl flex-col">
      <SheetHeader
        title="Your profile"
        description="This is the information we hold about you."
        meta={[
          { label: "Role", value: ROLE_LABELS[profile.role as AppRole] },
          {
            label: "Verification",
            value: (
              <Badge
                variant={
                  profile.verificationStatus === "verified"
                    ? "default"
                    : "outline"
                }
              >
                {profile.verificationStatus === "verified"
                  ? "Verified"
                  : "Not verified"}
              </Badge>
            ),
          },
        ]}
        actions={
          <Link href={`${base}/profile/edit`} className={buttonVariants()}>
            Edit profile
          </Link>
        }
      />
      {profile.requestedRole ? (
        <Notice title="Official access requested" className="mb-4">
          You asked for the {ROLE_LABELS[profile.requestedRole as AppRole]}{" "}
          role. An administrator will review it. Until then you can use the
          platform as a citizen.
          <div className="mt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await cancelRequest({});
                toast.success("Request cancelled.");
              }}
            >
              Cancel request
            </Button>
          </div>
        </Notice>
      ) : null}
      <dl className="rounded-md border border-border bg-card px-4">
        <Row label="Full name" value={profile.name} />
        <Row label="Email" value={profile.email} />
        <Row label="Phone" value={profile.phone} />
        <Row
          label="Preferred language"
          value={
            isAppLanguage(profile.preferredLanguage)
              ? LANGUAGE_NAMES[profile.preferredLanguage]
              : "English"
          }
        />
        <Row
          label="Location"
          value={placeLine([profile.city, profile.district, profile.state])}
        />
        {isOfficial ? (
          <>
            <Row label="Designation" value={profile.designation} />
            <Row label="Department" value={profile.departmentName} />
          </>
        ) : null}
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        Your role and verification status are set by an administrator and cannot
        be changed from this page.
      </p>
    </div>
  );
}