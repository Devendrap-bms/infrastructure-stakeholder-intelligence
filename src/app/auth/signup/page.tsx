"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/lib/convex-client";
import { useAuthClient } from "@/hooks/use-auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

type Role = "admin" | "department_admin" | "project_manager" | "analyst" | "citizen";

const roles = [
  { value: "admin", label: "Platform Administrator", description: "Overall platform administration and user management" },
  { value: "department_admin", label: "Department Administrator", description: "Manages projects within a department" },
  { value: "project_manager", label: "Project Official / Manager", description: "Creates and manages infrastructure projects" },
  { value: "analyst", label: "Analyst / Reviewer", description: "Reviews and analyzes project data and risks" },
  { value: "citizen", label: "Citizen", description: "Provides feedback on public infrastructure projects" },
];

export default function SignupPage() {
  const router = useRouter();
  const { signIn, isAuthenticated } = useAuthClient();
  const completeRegistration = useMutation(api.users.completeRegistration);
  const assignRole = useMutation(api.users.assignRole);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);

  const [department, setDepartment] = useState("");
  const [agency, setAgency] = useState("");
  const [organization, setOrganization] = useState("");
  const [expertise, setExpertise] = useState("");

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedRoleData = roles.find(r => r.value === selectedRole);

  const showDepartmentFields = selectedRole === "department_admin";
  const showAgencyField = selectedRole === "analyst";
  const showExpertiseField = selectedRole === "project_manager";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    if (!selectedRole) {
      setError("Please select a role");
      return;
    }

    // Citizen role signups don't need role assignment - they get citizen role by default
    if (selectedRole === "citizen") {
      try {
        await signIn(email, password, true);

        const finalName = name || email.split("@")[0];
        await completeRegistration({ name: finalName });

        router.push("/public/projects");
      } catch (err: any) {
        setError(err.message || "Signup failed");
      } finally {
        setIsLoading(false);
      }
      return;
    }

    setIsLoading(true);

    try {
      await signIn(email, password, true);

      const finalName = name || email.split("@")[0];
      await completeRegistration({ name: finalName });

      // Store role assignment for the register page to process
      const roleAssignment = {
        role: selectedRole,
        department,
        agency,
        expertise,
        organization,
      };
      sessionStorage.setItem("pending_role_assignment", JSON.stringify(roleAssignment));

      router.push("/auth/register");
    } catch (err: any) {
      setError(err.message || "Signup failed");
    } finally {
      setIsLoading(false);
    }
  };

  if (isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Card className="w-full max-w-md">
          <CardContent className="p-6">
            <p className="text-center text-muted-foreground">Redirecting...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Card className="w-full max-w-2xl">
        <CardHeader>
          <CardTitle>Create Your Account</CardTitle>
          <CardDescription>
            Join the Infrastructure Stakeholder Intelligence Platform
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            {error && <p className="text-sm text-destructive">{error}</p>}

            <div>
              <Label htmlFor="name">Full Name</Label>
              <Input
                id="name"
                placeholder="Enter your full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div>
              <Label htmlFor="role">Role</Label>
              <Select value={selectedRole || ""} onValueChange={(value) => setSelectedRole(value as Role)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select your role" />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((role) => (
                    <SelectItem key={role.value} value={role.value}>
                      <div>
                        <div className="font-medium">{role.label}</div>
                        <div className="text-sm text-muted-foreground">{role.description}</div>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                placeholder="Create a password (min 8 characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <div>
              <Label htmlFor="confirmPassword">Confirm Password</Label>
              <Input
                id="confirmPassword"
                type="password"
                placeholder="Confirm your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>

            {selectedRole === "department_admin" && (
              <div>
                <Label htmlFor="department">Department</Label>
                <Input
                  id="department"
                  placeholder="Department name"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  required
                />
              </div>
            )}

            {selectedRole === "analyst" && (
              <div>
                <Label htmlFor="agency">Assigned Agency</Label>
                <Input
                  id="agency"
                  placeholder="Agency name"
                  value={agency}
                  onChange={(e) => setAgency(e.target.value)}
                  required
                />
              </div>
            )}

            {selectedRole === "project_manager" && (
              <div>
                <Label htmlFor="expertise">Expertise / Designation</Label>
                <Input
                  id="expertise"
                  placeholder="e.g., Environmental Engineering, Risk Analyst"
                  value={expertise}
                  onChange={(e) => setExpertise(e.target.value)}
                />
              </div>
            )}

            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? "Creating Account..." : "Create Account"}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="flex justify-center">
          <p className="text-sm text-muted-foreground">
            Already have an account? <Link href="/auth/login" className="underline-offset-4 hover:underline">Login</Link>
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}