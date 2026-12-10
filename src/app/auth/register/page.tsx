"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/lib/convex-client";
import { useAuthClient } from "@/hooks/use-auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

type Role = "admin" | "department_admin" | "project_manager" | "analyst" | "citizen";

interface RoleAssignment {
  role: Role;
  department?: string;
  agency?: string;
  expertise?: string;
  organization?: string;
}

export default function RegisterPage() {
  const router = useRouter();
  const { isAuthenticated } = useAuthClient();
  const completeRegistration = useMutation(api.users.completeRegistration);
  const assignRole = useMutation(api.users.assignRole);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [roleAssignment, setRoleAssignment] = useState<RoleAssignment | null>(null);
  const [approvalRequired, setApprovalRequired] = useState(false);

  const currentUser = useQuery(api.auth.getUserWithRole, {});

  useEffect(() => {
    if (!isAuthenticated) {
      router.push("/auth/login");
      return;
    }

    const pendingRole = sessionStorage.getItem("pending_role_assignment");
    if (pendingRole) {
      try {
        const parsed = JSON.parse(pendingRole) as RoleAssignment;
        setRoleAssignment(parsed);
        sessionStorage.removeItem("pending_role_assignment");
      } catch {
        // Ignore parse errors
      }
    }

    const storedRole = localStorage.getItem("signup_role");
    if (storedRole) {
      try {
        const parsed = JSON.parse(storedRole) as RoleAssignment;
        setRoleAssignment(parsed);
        localStorage.removeItem("signup_role");
      } catch {
        // Ignore parse errors
      }
    }

    const storedEmail = localStorage.getItem("signup_email");
    if (storedEmail) {
      setEmail(storedEmail);
    }
  }, [isAuthenticated, router]);

  useEffect(() => {
    if (currentUser) {
      setEmail(currentUser.email);
    }
  }, [currentUser]);

  const handleRoleAssignment = async (userId: string) => {
    if (!roleAssignment) return;

    try {
      await assignRole({
        userId: userId as any,
        role: roleAssignment.role,
      });
    } catch (roleErr: any) {
      if (roleErr.message?.includes("Admin access required")) {
        setApprovalRequired(true);
      } else {
        setError(roleErr.message || "Role assignment failed");
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const finalName = name || email.split("@")[0];
      await completeRegistration({ name: finalName });

      // For citizen role, no further action needed
      if (roleAssignment?.role === "citizen") {
        router.push("/public/projects");
        setIsLoading(false);
        return;
      }

      // Redirect to dashboard after role assignment
      router.push("/dashboard");
    } catch (err: any) {
      setError(err.message || "Registration failed");
    } finally {
      setIsLoading(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Card className="w-full max-w-md">
          <CardContent className="p-6">
            <p className="text-center text-muted-foreground">Redirecting to login...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Check if user already has a role
  const currentRole = currentUser?.role as Role | undefined;
  const roleAlreadyAssigned = currentRole && currentRole !== "citizen";

  if (roleAlreadyAssigned) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Registration Complete</CardTitle>
            <CardDescription>
              Your account has already been set up. Redirecting to your dashboard...
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-center text-muted-foreground">Redirecting...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // If no role assignment in session, redirect to signup
  if (!roleAssignment) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Card className="w-full max-w-md">
          <CardContent className="p-6">
            <p className="text-center text-muted-foreground">No role selection found. Redirecting to signup...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Complete Registration</CardTitle>
          <CardDescription>
            Enter your profile information to complete registration
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <p className="text-sm text-destructive">{error}</p>}

            {approvalRequired && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-4">
                <p className="text-sm text-amber-800">
                  <strong>Admin approval required.</strong> Your role selection requires administrator review.
                  Please contact your system administrator for role assignment.
                </p>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="name">Full Name</Label>
              <Input
                id="name"
                placeholder="Enter your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                readOnly
              />
            </div>

            <div className="bg-muted/50 p-4 rounded-lg border">
              <h4 className="font-medium mb-2">Selected Role</h4>
              <p className="text-sm text-muted-foreground">
                {roleAssignment.role.replace("_", " ")}
              </p>
              {roleAssignment.department && (
                <p className="text-sm text-muted-foreground">
                  Department: {roleAssignment.department}
                </p>
              )}
              {roleAssignment.agency && (
                <p className="text-sm text-muted-foreground">
                  Agency: {roleAssignment.agency}
                </p>
              )}
              {roleAssignment.expertise && (
                <p className="text-sm text-muted-foreground">
                  Expertise: {roleAssignment.expertise}
                </p>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? "Completing registration..." : "Complete Registration"}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="flex justify-center">
          <p className="text-sm text-muted-foreground">
            Already registered? <Link href="/auth/login" className="underline-offset-4 hover:underline">Login</Link>
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}