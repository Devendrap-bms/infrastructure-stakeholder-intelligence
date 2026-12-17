"use client";

import { useConvexAuth } from "convex/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AuthLayout } from "@/components/app/auth-layout";
import { describedBy, Field } from "@/components/app/field";
import { Notice } from "@/components/app/page-states";
import { PasswordInput } from "@/components/app/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthClient } from "@/hooks/use-auth-client";
import { safeNextPath } from "@/lib/domain";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { signIn } = useAuthClient();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const next = safeNextPath(params.get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>(
    {},
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoading && isAuthenticated) router.replace(next ?? "/dashboard");
  }, [isLoading, isAuthenticated, next, router]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const nextErrors: typeof errors = {};
    if (!EMAIL_PATTERN.test(email.trim()))
      nextErrors.email = "Enter a valid email address.";
    if (!password) nextErrors.password = "Enter your password.";
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await signIn(email.trim(), password, false);
      router.replace(next ?? "/dashboard");
    } catch {
      setFormError(
        "The email or password is not correct. Check them and try again.",
      );
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Log in"
      description="Use the email and password you registered with."
      footer={
        <p>
          New here?{" "}
          <Link
            href="/auth/signup"
            className="font-medium text-primary hover:underline"
          >
            Create a citizen account
          </Link>
        </p>
      }
    >
      {params.get("registered") === "1" ? (
        <Notice title="Account created">
          Log in to finish setting up your profile.
        </Notice>
      ) : null}
      {params.get("reset") === "1" ? (
        <Notice title="Password changed">Log in with your new password.</Notice>
      ) : null}
      {params.get("reason") === "expired" ? (
        <Notice tone="warning" title="Your session has expired">
          For your security you have been signed out. Log in again to continue.
        </Notice>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {formError ? (
          <Notice tone="warning" title="Could not log in">
            {formError}
          </Notice>
        ) : null}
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
        <Field id="password" label="Password" error={errors.password} required>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!errors.password}
            aria-describedby={describedBy("password", errors.password)}
          />
        </Field>
        <div className="flex justify-end">
          <Link
            href="/auth/forgot-password"
            className="text-sm text-primary hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <Button type="submit" size="lg" disabled={submitting}>
          {submitting ? "Logging in…" : "Log in"}
        </Button>
      </form>
    </AuthLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}