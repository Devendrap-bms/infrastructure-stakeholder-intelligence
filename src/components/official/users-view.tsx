"use client";

import { useMutation, useQuery } from "convex/react";
import { Search } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { LabeledSelect } from "@/components/app/labeled-select";
import { EmptyState, ListSkeleton, Notice } from "@/components/app/page-states";
import { SheetHeader } from "@/components/app/sheet-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/convex-client";
import { formatDate } from "@/lib/domain";
import { type AppRole, ROLE_LABELS } from "@/lib/nav";
import type { AppUserRow, DepartmentRow } from "@/lib/official-types";
import { useOfficialRole } from "@/lib/use-official-role";
import type { Id } from "../../../convex/_generated/dataModel";

const ALL = "all";
const ROLE_OPTIONS = (Object.keys(ROLE_LABELS) as AppRole[]).map((r) => ({
  value: r as string,
  label: ROLE_LABELS[r],
}));

function errorText(e: unknown) {
  return e instanceof Error
    ? e.message.replace(/^.*Uncaught Error:\s*/, "")
    : "That did not work.";
}

export function UsersView() {
  const { base } = useOfficialRole();
  const users = useQuery(api.users.listUsers, {}) as AppUserRow[] | undefined;
  const [search, setSearch] = useState("");
  const [role, setRole] = useState(ALL);
  const [verification, setVerification] = useState(ALL);

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (users ?? []).filter(
      (u) =>
        (role === ALL || u.role === role) &&
        (verification === ALL ||
          (verification === "requests" && !!u.requestedRole) ||
          (verification === "pending" &&
            u.role !== "citizen" &&
            u.verificationStatus !== "verified") ||
          (verification === "blocked" && u.isBlocked)) &&
        (!needle || `${u.name} ${u.email}`.toLowerCase().includes(needle)),
    );
  }, [users, search, role, verification]);

  const requests = (users ?? []).filter((u) => u.requestedRole).length;
  const pending = (users ?? []).filter(
    (u) => u.role !== "citizen" && u.verificationStatus !== "verified",
  ).length;

  return (
    <div className="flex flex-col gap-4">
      <SheetHeader
        title="Users and roles"
        description="Citizens register themselves. Officials get their role from an administrator."
        meta={[
          { label: "Users", value: users?.length ?? "…" },
          { label: "Access requests", value: users ? requests : "…" },
          { label: "Officials to verify", value: users ? pending : "…" },
        ]}
      />
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem_14rem]">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search users"
            placeholder="Search by name or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <LabeledSelect
          value={role}
          onValueChange={setRole}
          options={[{ value: ALL, label: "All roles" }, ...ROLE_OPTIONS]}
        />
        <LabeledSelect
          value={verification}
          onValueChange={setVerification}
          options={[
            { value: ALL, label: "Everyone" },
            { value: "requests", label: "Access requests" },
            { value: "pending", label: "Officials to verify" },
            { value: "blocked", label: "Blocked accounts" },
          ]}
        />
      </div>

      {users === undefined ? (
        <ListSkeleton />
      ) : shown.length === 0 ? (
        <EmptyState title="No users match" />
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
          {shown.map((u) => (
            <li key={u._id}>
              <Link
                href={`${base}/users/${u._id}`}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-muted"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {u.name}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {u.email} · joined {formatDate(u.createdAt)}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{ROLE_LABELS[u.role]}</Badge>
                  {u.role !== "citizen" ? (
                    <Badge
                      variant="outline"
                      className={
                        u.verificationStatus === "verified"
                          ? "border-verified/50 text-verified"
                          : "border-primary/50 text-primary"
                      }
                    >
                      {u.verificationStatus === "verified"
                        ? "Verified"
                        : "Not verified"}
                    </Badge>
                  ) : null}
                  {u.requestedRole ? (
                    <Badge
                      variant="outline"
                      className="border-primary/50 text-primary"
                    >
                      Requested: {ROLE_LABELS[u.requestedRole]}
                    </Badge>
                  ) : null}
                  {u.isBlocked ? (
                    <Badge
                      variant="outline"
                      className="border-destructive/50 text-destructive"
                    >
                      Blocked
                    </Badge>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Pending =
  | null
  | { kind: "role"; role: AppRole }
  | { kind: "block"; value: boolean }
  | { kind: "verify"; value: "verified" | "unverified" }
  | { kind: "request"; decision: "approve" | "reject" };

export function UserDetailsView() {
  const { base } = useOfficialRole();
  const params = useParams<{ userId: string }>();
  const userId = params.userId as Id<"user">;
  const users = useQuery(api.users.listUsers, {}) as AppUserRow[] | undefined;
  const departments = useQuery(api.departments.listDepartments, {}) as
    | DepartmentRow[]
    | undefined;
  const assignRole = useMutation(api.users.assignRole);
  const setDept = useMutation(api.users.assignDepartmentToUser);
  const clearDept = useMutation(api.users.removeDepartmentFromUser);
  const setBlocked = useMutation(api.users.updateUserAccountStatus);
  const setVerified = useMutation(api.officials.setVerificationStatus);
  const resolveRequest = useMutation(api.officials.resolveRoleRequest);

  const [roleChoice, setRoleChoice] = useState<string | null>(null);
  const [deptChoice, setDeptChoice] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);

  if (users === undefined || departments === undefined)
    return <ListSkeleton rows={3} />;
  const user = users.find((u) => u._id === userId);
  if (!user) {
    return (
      <EmptyState
        title="User not found"
        action={
          <Link
            href={`${base}/users`}
            className="text-sm text-primary underline"
          >
            Back to users
          </Link>
        }
      />
    );
  }

  const currentDept = departments.find((d) => d._id === user.departmentId);
  const deptOptions = [
    { value: "none", label: "No department" },
    ...departments
      .filter((d) => d.isActive)
      .map((d) => ({ value: d._id as string, label: d.name })),
  ];
  const selectedRole = roleChoice ?? user.role;
  const selectedDept = deptChoice ?? user.departmentId ?? "none";

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      toast.success(done);
      setPending(null);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveDepartment() {
    if (!user) return;
    if (selectedDept === "none")
      await run(() => clearDept({ userId: user._id }), "Department removed.");
    else
      await run(
        () =>
          setDept({
            userId: user._id,
            departmentId: selectedDept as Id<"departments">,
          }),
        "Department updated.",
      );
    setDeptChoice(null);
  }

  const dialog =
    pending?.kind === "role"
      ? {
          title: `Change role to ${ROLE_LABELS[pending.role]}?`,
          text:
            pending.role === "citizen"
              ? "This removes official access."
              : "This gives the person access to official pages.",
        }
      : pending?.kind === "block"
        ? {
            title: pending.value
              ? "Block this account?"
              : "Unblock this account?",
            text: pending.value
              ? "They are signed out of protected pages straight away."
              : "They can use the platform again.",
          }
        : pending?.kind === "verify"
          ? {
              title:
                pending.value === "verified"
                  ? "Verify this official?"
                  : "Withdraw verification?",
              text: "The person is notified.",
            }
          : pending?.kind === "request"
            ? {
                title:
                  pending.decision === "approve"
                    ? `Approve ${user.requestedRole ? ROLE_LABELS[user.requestedRole] : "the"} role?`
                    : "Reject this request?",
                text:
                  pending.decision === "approve"
                    ? "The person becomes an official with this role. Choose a department first if they need one. The person is notified."
                    : "The person stays a citizen and is notified.",
              }
            : null;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <Link
        href={`${base}/users`}
        className="w-fit text-sm text-muted-foreground hover:text-foreground"
      >
        ← All users
      </Link>
      <SheetHeader
        title={user.name}
        description={user.email}
        meta={[
          { label: "Role", value: ROLE_LABELS[user.role] },
          { label: "Department", value: currentDept?.name ?? "None" },
          {
            label: "Verification",
            value:
              user.role === "citizen"
                ? "Not applicable"
                : user.verificationStatus === "verified"
                  ? "Verified"
                  : "Not verified",
          },
          { label: "Account", value: user.isBlocked ? "Blocked" : "Active" },
        ]}
      />
      {user.requestedRole ? (
        <section
          aria-labelledby="request"
          className="flex flex-col gap-3 rounded-md border border-primary/40 bg-card p-4 md:p-6"
        >
          <h2 id="request" className="text-lg font-semibold">
            Access request
          </h2>
          <p className="text-sm text-muted-foreground">
            {user.name} asked for the {ROLE_LABELS[user.requestedRole]} role.
            Nothing has changed yet. Check who they are before approving, and
            pick a department below if the role needs one.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy}
              onClick={() =>
                setPending({ kind: "request", decision: "approve" })
              }
            >
              Approve
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                setPending({ kind: "request", decision: "reject" })
              }
            >
              Reject
            </Button>
          </div>
        </section>
      ) : null}
      {!user.registrationCompleted ? (
        <Notice>This person has not completed their profile yet.</Notice>
      ) : null}

      <section
        aria-labelledby="role"
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 md:p-6"
      >
        <h2 id="role" className="text-lg font-semibold">
          Role
        </h2>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="w-full sm:w-64">
            <LabeledSelect
              value={selectedRole}
              onValueChange={setRoleChoice}
              options={ROLE_OPTIONS}
            />
          </div>
          <Button
            disabled={selectedRole === user.role || busy}
            onClick={() =>
              setPending({ kind: "role", role: selectedRole as AppRole })
            }
          >
            Change role
          </Button>
        </div>
      </section>

      <section
        aria-labelledby="dept"
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 md:p-6"
      >
        <h2 id="dept" className="text-lg font-semibold">
          Department
        </h2>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="w-full sm:w-64">
            <LabeledSelect
              value={selectedDept}
              onValueChange={setDeptChoice}
              options={deptOptions}
            />
          </div>
          <Button
            disabled={selectedDept === (user.departmentId ?? "none") || busy}
            onClick={saveDepartment}
          >
            Save department
          </Button>
        </div>
      </section>

      <section
        aria-labelledby="status"
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 md:p-6"
      >
        <h2 id="status" className="text-lg font-semibold">
          Verification and access
        </h2>
        <div className="flex flex-wrap gap-2">
          {user.role !== "citizen" ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                setPending({
                  kind: "verify",
                  value:
                    user.verificationStatus === "verified"
                      ? "unverified"
                      : "verified",
                })
              }
            >
              {user.verificationStatus === "verified"
                ? "Withdraw verification"
                : "Verify official"}
            </Button>
          ) : null}
          <Button
            variant={user.isBlocked ? "outline" : "destructive"}
            disabled={busy}
            onClick={() =>
              setPending({ kind: "block", value: !user.isBlocked })
            }
          >
            {user.isBlocked ? "Unblock account" : "Block account"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Every change here is written to the audit log.
        </p>
      </section>

      <Dialog
        open={pending !== null}
        onOpenChange={(o) => !o && !busy && setPending(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialog?.title}</DialogTitle>
            <DialogDescription>{dialog?.text}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setPending(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                if (!pending || !user) return;
                if (pending.kind === "role")
                  void run(
                    () => assignRole({ userId: user._id, role: pending.role }),
                    "Role updated.",
                  ).then(() => setRoleChoice(null));
                else if (pending.kind === "block")
                  void run(
                    () =>
                      setBlocked({
                        userId: user._id,
                        isBlocked: pending.value,
                      }),
                    pending.value ? "Account blocked." : "Account unblocked.",
                  );
                else if (pending.kind === "request")
                  void run(
                    () =>
                      resolveRequest({
                        userId: user._id,
                        decision: pending.decision,
                        departmentId:
                          pending.decision === "approve" &&
                          selectedDept !== "none"
                            ? (selectedDept as Id<"departments">)
                            : undefined,
                      }),
                    pending.decision === "approve"
                      ? "Request approved."
                      : "Request rejected.",
                  );
                else
                  void run(
                    () =>
                      setVerified({ userId: user._id, status: pending.value }),
                    "Verification updated.",
                  );
              }}
            >
              {busy ? "Working…" : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}