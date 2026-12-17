"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthLayout } from "@/components/app/auth-layout";
import { describedBy, Field } from "@/components/app/field";
import { LabeledSelect } from "@/components/app/labeled-select";
import { Notice } from "@/components/app/page-states";
import { PasswordInput } from "@/components/app/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import {
  REQUESTED_ROLE_KEY,
  SIGNUP_ROLE_OPTIONS,
  safeNextPath,
} from "@/lib/domain";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Errors = Partial<
  Record<"name" | "email" | "password" | "confirm" | "terms", string>
>;

function SignupForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"));
  const [accountType, setAccountType] = useState("citizen");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function validate(): Errors {
    const next: Errors = {};
    if (name.trim().length < 2) next.name = "Enter your full name.";
    if (!EMAIL_PATTERN.test(email.trim()))
      next.email = "Enter a valid email address.";
    if (password.length < 8) next.password = "Use at least 8 characters.";
    else if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      next.password = "Use a mix of letters and numbers.";
    }
    if (confirm !== password) next.confirm = "The passwords do not match.";
    if (!accepted)
      next.terms = "You need to accept the terms and privacy policy.";
    return next;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const found = validate();
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    const result = await authClient.signUp.email({
      name: name.trim(),
      email: email.trim(),
      password,
    });
    if (result.error) {
      // A configuration problem is not the person's mistake: say so plainly
      if (result.error.message?.toLowerCase().includes("origin")) {
        setFormError(
          "Sign-up is not set up for this web address yet. Please tell the administrator.",
        );
        setSubmitting(false);
        return;
      }
      // Same wording whether or not the email is already registered
      setFormError(
        "We could not create this account. If you may already have one, log in or reset your password.",
      );
      setSubmitting(false);
      return;
    }
    // An official role is only a request. It is sent once the profile is completed.
    try {
      if (accountType === "citizen")
        window.localStorage.removeItem(REQUESTED_ROLE_KEY);
      else window.localStorage.setItem(REQUESTED_ROLE_KEY, accountType);
    } catch {
      // Without storage the request can be made later from the profile page.
    }
    // Registration does not log the person in: they log in next.
    await authClient.signOut();
    router.replace(
      `/auth/login?registered=1${next ? `&next=${encodeURIComponent(next)}` : ""}`,
    );
  }

  return (
    <AuthLayout
      title="Create a citizen account"
      description="Citizen accounts let you follow projects, share feedback and ask questions."
      footer={
        <p>
          Already registered?{" "}
          <Link
            href={
              next
                ? `/auth/login?next=${encodeURIComponent(next)}`
                : "/auth/login"
            }
            className="font-medium text-primary hover:underline"
          >
            Log in
          </Link>
          . Officials are given access by an administrator.
        </p>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {formError ? (
          <Notice tone="warning" title="Could not create account">
            {formError}{" "}
            <Link
              href="/auth/forgot-password"
              className="font-medium underline"
            >
              Reset password
            </Link>
          </Notice>
        ) : null}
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
        <Field id="email" label="Email" error={errors.email} required>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!errors.email}
            aria-describedby={describedBy("email", errors.email)}
          />
        </Field>
        <Field
          id="password"
          label="Password"
          hint="At least 8 characters, with letters and numbers."
          error={errors.password}
          required
        >
          <PasswordInput
            id="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!errors.password}
            aria-describedby={describedBy("password", errors.password, "hint")}
          />
        </Field>
        <Field
          id="confirm"
          label="Confirm password"
          error={errors.confirm}
          required
        >
          <PasswordInput
            id="confirm"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            aria-invalid={!!errors.confirm}
            aria-describedby={describedBy("confirm", errors.confirm)}
          />
        </Field>
        <Field
          id="role"
          label="Account type"
          hint="Everyone starts as a citizen. For an official role, an administrator reviews your request before anything changes."
        >
          <LabeledSelect
            value={accountType}
            onValueChange={setAccountType}
            options={SIGNUP_ROLE_OPTIONS}
          />
        </Field>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-start gap-2">
            <input
              id="terms"
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              className="mt-1 h-4 w-4 accent-primary"
              aria-invalid={!!errors.terms}
              aria-describedby={describedBy("terms", errors.terms)}
            />
            <label htmlFor="terms" className="text-sm">
              I accept the{" "}
              <Link
                href="/help#terms"
                className="text-primary underline"
                target="_blank"
              >
                terms
              </Link>{" "}
              and{" "}
              <Link
                href="/help#privacy"
                className="text-primary underline"
                target="_blank"
              >
                privacy policy
              </Link>
              .
            </label>
          </div>
          {errors.terms ? (
            <p id="terms-error" className="text-sm text-destructive">
              {errors.terms}
            </p>
          ) : null}
        </div>
        <Button type="submit" size="lg" disabled={submitting || !accepted}>
          {submitting ? "Creating account…" : "Create account"}
        </Button>
      </form>
    </AuthLayout>
  );
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}