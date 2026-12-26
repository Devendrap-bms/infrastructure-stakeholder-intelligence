"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AuthLayout } from "@/components/app/auth-layout";
import { describedBy, Field } from "@/components/app/field";
import { Notice } from "@/components/app/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { SUPPORT_EMAIL } from "@/lib/site-config";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setError(undefined);
    setSubmitting(true);
    try {
      await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: "/auth/reset-password",
      });
    } catch {
      // The same message is shown whatever happens, so this page never
      // reveals whether an account exists for the email.
    }
    setSent(true);
    setSubmitting(false);
  }

  return (
    <AuthLayout
      title="Reset your password"
      description="Enter the email you registered with."
      footer={
        <Link
          href="/auth/login"
          className="inline-flex items-center gap-1 text-primary hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back to log in
        </Link>
      }
    >
      {sent ? (
        <div className="flex flex-col gap-4">
          <Notice title="Request received">
            If an account exists for that email, an administrator can now give
            you a one-time reset link. Reset emails are not sent from this
            platform.
          </Notice>
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
            <li>
              Contact your platform administrator
              {SUPPORT_EMAIL ? (
                <>
                  {" "}
                  at{" "}
                  <a
                    className="text-primary underline"
                    href={`mailto:${SUPPORT_EMAIL}`}
                  >
                    {SUPPORT_EMAIL}
                  </a>
                </>
              ) : null}{" "}
              and confirm who you are.
            </li>
            <li>They will give you a link that works for one hour.</li>
            <li>Open the link and choose a new password.</li>
          </ol>
          <Link
            href="/auth/reset-password"
            className="text-sm text-primary hover:underline"
          >
            I already have a reset code
          </Link>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-4"
        >
          <Field id="email" label="Email" error={error} required>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!error}
              aria-describedby={describedBy("email", error)}
            />
          </Field>
          <Button type="submit" size="lg" disabled={submitting}>
            {submitting ? "Sending request…" : "Request reset link"}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}