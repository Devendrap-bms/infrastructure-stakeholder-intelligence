"use client";

import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { describedBy, Field } from "@/components/app/field";
import { LabeledSelect } from "@/components/app/labeled-select";
import { ListSkeleton, Notice } from "@/components/app/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/convex-client";
import {
  INDIAN_STATES,
  isAppLanguage,
  LANGUAGE_SELECT_OPTIONS,
  REQUESTED_ROLE_KEY,
} from "@/lib/domain";
import { homePathForRole } from "@/lib/nav";
import { useAreaBase } from "@/lib/use-area-base";

function readRequestedRole():
  | "project_manager"
  | "department_admin"
  | "analyst"
  | null {
  try {
    const value = window.localStorage.getItem(REQUESTED_ROLE_KEY);
    window.localStorage.removeItem(REQUESTED_ROLE_KEY);
    return value === "project_manager" ||
      value === "department_admin" ||
      value === "analyst"
      ? value
      : null;
  } catch {
    return null;
  }
}

const PHONE_PATTERN = /^\+?[0-9][0-9\s-]{6,17}$/;
const STATE_OPTIONS = INDIAN_STATES.map((s) => ({ value: s, label: s }));

type FormErrors = Partial<
  Record<"name" | "phone" | "state" | "district" | "designation", string>
>;

export function ProfileForm({ mode }: { mode: "complete" | "edit" }) {
  const router = useRouter();
  const base = useAreaBase();
  const profile = useQuery(api.profile.getMyProfile, {});
  const saveProfile = useMutation(api.profile.saveMyProfile);
  const requestRole = useMutation(api.profile.requestOfficialRole);

  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [language, setLanguage] = useState("en");
  const [state, setState] = useState("");
  const [district, setDistrict] = useState("");
  const [city, setCity] = useState("");
  const [designation, setDesignation] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!profile || loaded) return;
    setName(profile.name ?? "");
    setPhone(profile.phone ?? "");
    setLanguage(
      isAppLanguage(profile.preferredLanguage)
        ? profile.preferredLanguage
        : "en",
    );
    setState(profile.state ?? "");
    setDistrict(profile.district ?? "");
    setCity(profile.city ?? "");
    setDesignation(profile.designation ?? "");
    setLoaded(true);
  }, [profile, loaded]);

  // Someone who already finished their profile has no reason to be on the completion page
  useEffect(() => {
    if (mode === "complete" && profile?.registrationCompleted) {
      router.replace(homePathForRole(profile.role));
    }
  }, [mode, profile, router]);

  if (profile === undefined || (profile && !loaded))
    return <ListSkeleton rows={4} />;
  if (profile === null) {
    return (
      <Notice tone="warning">
        Your profile could not be loaded. Log in again.
      </Notice>
    );
  }

  const isOfficial = profile.role !== "citizen";

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting || !profile) return;
    const found: FormErrors = {};
    if (name.trim().length < 2) found.name = "Enter your full name.";
    if (phone.trim() && !PHONE_PATTERN.test(phone.trim()))
      found.phone = "Enter a valid phone number.";
    if (!state) found.state = "Choose your state.";
    if (!district.trim()) found.district = "Enter your district.";
    if (isOfficial && !designation.trim())
      found.designation = "Enter your designation.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      await saveProfile({
        name: name.trim(),
        phone: phone.trim() || undefined,
        preferredLanguage: isAppLanguage(language) ? language : "en",
        state,
        district: district.trim(),
        city: city.trim() || undefined,
        designation: isOfficial ? designation.trim() : undefined,
      });
      toast.success(
        mode === "complete" ? "Profile saved. Welcome!" : "Profile updated.",
      );
      if (mode === "complete" && profile.role === "citizen") {
        const asked = readRequestedRole();
        if (asked) {
          try {
            await requestRole({ role: asked });
            toast.info(
              "Your request for official access was sent to an administrator.",
            );
          } catch {
            toast.error(
              "Your access request could not be sent. You can ask again from your profile.",
            );
          }
        }
      }
      router.replace(
        mode === "complete" ? homePathForRole(profile.role) : `${base}/profile`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save your profile.",
      );
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <Field id="name" label="Full name" error={errors.name} required>
        <Input
          id="name"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={!!errors.name}
          aria-describedby={describedBy("name", errors.name)}
        />
      </Field>
      <Field
        id="phone"
        label="Phone number"
        hint="Optional."
        error={errors.phone}
      >
        <Input
          id="phone"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          aria-invalid={!!errors.phone}
          aria-describedby={describedBy("phone", errors.phone, "hint")}
        />
      </Field>
      <Field
        id="language"
        label="Preferred language"
        hint="Used as the default for feedback and questions."
      >
        <LabeledSelect
          value={language}
          onValueChange={setLanguage}
          options={LANGUAGE_SELECT_OPTIONS}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="state" label="State" error={errors.state} required>
          <LabeledSelect
            value={state}
            onValueChange={setState}
            options={STATE_OPTIONS}
            placeholder="Choose state"
          />
        </Field>
        <Field id="district" label="District" error={errors.district} required>
          <Input
            id="district"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            aria-invalid={!!errors.district}
            aria-describedby={describedBy("district", errors.district)}
          />
        </Field>
      </div>
      <Field id="city" label="City or locality" hint="Optional.">
        <Input
          id="city"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          aria-describedby="city-hint"
        />
      </Field>

      {isOfficial ? (
        <>
          <Field
            id="designation"
            label="Designation"
            error={errors.designation}
            required
          >
            <Input
              id="designation"
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              aria-invalid={!!errors.designation}
              aria-describedby={describedBy("designation", errors.designation)}
            />
          </Field>
          <Field
            id="department"
            label="Department"
            hint="Assigned by an administrator. Saving your profile does not change your role or verification."
          >
            <Input
              id="department"
              value={profile.departmentName ?? "Not assigned yet"}
              readOnly
              disabled
            />
          </Field>
        </>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" size="lg" disabled={submitting}>
          {submitting
            ? "Saving…"
            : mode === "complete"
              ? "Save and continue"
              : "Save changes"}
        </Button>
        {mode === "edit" ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => router.push(`${base}/profile`)}
          >
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}