"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthLayout } from "@/components/app/auth-layout";
import { describedBy, Field } from "@/components/app/field";
import { Notice } from "@/components/app/page-states";
import { PasswordInput } from "@/components/app/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

type Errors = Partial<Record<"token" | "password" | "confirm", string>>;

function ResetForm() {
  const router = useRouter();
  const params = useSearchParams();
  const tokenFromLink = params.get("token") ?? "";
  const linkInvalid = params.get("error") === "INVALID_TOKEN";

  const [token, setToken] = useState(tokenFromLink);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const found: Errors = {};
    if (!token.trim())
      found.token = "Enter the reset code from your administrator.";
    if (password.length < 8) found.password = "Use at least 8 characters.";
    else if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      found.password = "Use a mix of letters and numbers.";
    }
    if (confirm !== password) found.confirm = "The passwords do not match.";
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    const result = await authClient.resetPassword({
      newPassword: password,
      token: token.trim(),
    });
    if (result.error) {
      setFormError(
        "This reset link is invalid or has expired. Request a new one and ask your administrator for a fresh link.",
      );
      setSubmitting(false);
      return;
    }
    router.replace("/auth/login?reset=1");
  }

  return (
    <AuthLayout
      title="Choose a new password"
      description="Use the one-time link your administrator gave you."
      footer={
        <p>
          Link not working?{" "}
          <Link
            href="/auth/forgot-password"
            className="font-medium text-primary hover:underline"
          >
            Request a new one
          </Link>
        </p>
      }
    >
      {linkInvalid ? (
        <Notice tone="warning" title="This link is no longer valid">
          Reset links expire after one hour and work once.
        </Notice>
      ) : null}
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {formError ? (
          <Notice tone="warning" title="Could not reset password">
            {formError}
          </Notice>
        ) : null}
        {tokenFromLink ? null : (
          <Field id="token" label="Reset code" error={errors.token} required>
            <Input
              id="token"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              aria-invalid={!!errors.token}
              aria-describedby={describedBy("token", errors.token)}
            />
          </Field>
        )}
        <Field
          id="password"
          label="New password"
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
          label="Confirm new password"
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
        <Button type="submit" size="lg" disabled={submitting}>
          {submitting ? "Saving…" : "Change password"}
        </Button>
      </form>
    </AuthLayout>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}