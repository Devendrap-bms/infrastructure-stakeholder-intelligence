"use client";

import { useMutation, useQuery } from "convex/react";
import { Check, Copy, KeyRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AuthGate } from "@/components/app/auth-gate";
import { EmptyState, ListSkeleton, Notice } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/convex-client";
import { formatDateTime } from "@/lib/domain";
import type { PasswordResetRow } from "@/lib/types";

export default function PasswordResetsPage() {
  const rows = useQuery(api.password_reset.listPasswordResetRequests, {}) as
    | PasswordResetRow[]
    | undefined;
  const reveal = useMutation(api.password_reset.revealPasswordResetToken);
  const [link, setLink] = useState<{
    email: string;
    url: string;
    expiresAt: number;
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleReveal(row: PasswordResetRow) {
    setBusy(row._id);
    try {
      const result = await reveal({ requestId: row._id });
      setLink({
        email: row.email,
        url: `${window.location.origin}/auth/reset-password?token=${encodeURIComponent(result.token)}`,
        expiresAt: result.expiresAt,
      });
      setCopied(false);
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message.replace(/^.*Uncaught Error:\s*/, "")
          : "Could not open this request.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      toast.error("Copy failed. Select the link and copy it manually.");
    }
  }

  return (
    <AuthGate allow={["admin"]}>
      <div className="mx-auto flex max-w-4xl flex-col gap-4">
        <SheetHeader
          title="Password reset requests"
          description="No email is sent from this platform. After confirming the person's identity, reveal their one-time link and give it to them directly."
          meta={[{ label: "Requests", value: rows?.length ?? "…" }]}
        />
        <Notice tone="warning" title="Handle links like passwords">
          Anyone with the link can set a new password for that account. Each
          reveal is recorded in the audit log.
        </Notice>

        {rows === undefined ? (
          <ListSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={KeyRound}
            title="No reset requests"
            description="Requests appear here when someone uses Forgot password."
          />
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
            {rows.map((row) => (
              <li
                key={row._id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{row.email}</p>
                  <p className="text-xs text-muted-foreground">
                    Requested {formatDateTime(row.requestedAt)} · expires{" "}
                    {formatDateTime(row.expiresAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={row.status === "pending" ? "default" : "outline"}
                  >
                    {row.status === "pending"
                      ? "Waiting"
                      : row.status === "delivered"
                        ? "Link revealed"
                        : "Expired"}
                  </Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={row.status === "expired" || busy === row._id}
                    onClick={() => handleReveal(row)}
                  >
                    {busy === row._id ? "Opening…" : "Reveal link"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <Dialog open={!!link} onOpenChange={(open) => !open && setLink(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reset link for {link?.email}</DialogTitle>
              <DialogDescription>
                Give this link to the account owner only. It works once and
                expires at {link ? formatDateTime(link.expiresAt) : ""}.
              </DialogDescription>
            </DialogHeader>
            <div className="flex gap-2">
              <Input
                readOnly
                value={link?.url ?? ""}
                aria-label="Reset link"
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button variant="outline" onClick={copy}>
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}{" "}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AuthGate>
  );
}