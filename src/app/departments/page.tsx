"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/lib/convex-client";
import { useRouter } from "next/navigation";
import {
  Building,
  Users,
  Shield,
  ShieldPlus,
  UserMinus,
  Plus,
  AlertTriangle,
  ChevronLeft,
  Copy,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState } from "react";

const ROLES = [
  { value: "analyst", label: "Analyst/Reviewer", color: "bg-chart-3/20 text-chart-3" },
  { value: "project_manager", label: "Project Manager", color: "bg-chart-2/20 text-chart-2" },
  { value: "member", label: "Member", color: "bg-muted text-muted-foreground" },
];

function StatCard({ title, value, icon }: { title: string; value: number | string; icon: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <div className="text-primary">{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold text-card-foreground">{value}</div>
      </CardContent>
    </Card>
  );
}

export default function DepartmentsPage() {
  const router = useRouter();

  // Get current user with role and department
  const currentUser = useQuery(api.auth.getUserWithRole, {});
  const myDepartmentId = currentUser?.departmentId;

  // Get departments the user can access
  const departments = useQuery(api.departments.listDepartments, {}) || [];

  // Find user's department
  const userDepartment = myDepartmentId ? departments.find(d => d._id === myDepartmentId) : null;

  // Get full department details (authenticated access)
  const deptDetails = userDepartment ? useQuery(api.departments.getDepartment, { departmentId: userDepartment as any }) : undefined;

  // Get department projects (department admin only)
  const listDepartmentProjects = userDepartment ? useQuery(api.departments.listDepartmentProjects, { departmentId: userDepartment as any }) : undefined;

  // Mutations for department admin
  const addDepartmentMember = useMutation(api.departments.addDepartmentMember);
  const removeDepartmentMember = useMutation(api.departments.removeDepartmentMember);

  // Search state for users
  const [userSearchTerm, setUserSearchTerm] = useState("");

  // Add member state
  const [newMemberUserId, setNewMemberUserId] = useState("");
  const [newMemberRole, setNewMemberRole] = useState<"admin" | "member">("member");

  // Remove member state (for confirmation)
  const [memberToRemove, setMemberToRemove] = useState<string | null>(null);

  const handleAddMember = async () => {
    if (!newMemberUserId.trim() || !userDepartment) return;

    try {
      await addDepartmentMember({
        departmentId: userDepartment as any,
        userId: newMemberUserId as any,
        role: newMemberRole,
      });
      alert("Member added successfully");
      setNewMemberUserId("");
    } catch (e) {
      alert("Failed to add member: " + (e as Error).message);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!userDepartment) return;

    try {
      await removeDepartmentMember({
        departmentId: userDepartment as any,
        userId,
      });
      alert("Member removed successfully");
      setMemberToRemove(null);
    } catch (e) {
      alert("Failed to remove member: " + (e as Error).message);
      setMemberToRemove(null);
    }
  };

  if (!currentUser) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Department Management</h1>
        </div>
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  // Check if user is admin (either platform admin or department admin)
  const isPlatformAdmin = currentUser.role === "admin";
  const isDeptAdmin = currentUser.role === "department_admin";

  if (!isPlatformAdmin && !isDeptAdmin) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Department Management</h1>
        </div>
        <Card>
          <CardContent className="pt-6 text-center">
            <Shield className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground mb-2">Access Denied</p>
            <p className="text-sm text-muted-foreground">
              Department admin or platform admin access required to view this page.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // If no department assigned, show option to switch or select
  if (!userDepartment) {
    return (
      <div className="space-y-6">
        <div className="flex items-center">
          <Button variant="ghost" onClick={() => router.back()}>
            <ChevronLeft className="mr-2 h-4 w-4" />
            Back
          </Button>
        </div>
        <h1 className="text-2xl font-bold">Department Management</h1>

        <Card>
          <CardHeader>
            <CardTitle>No Department Assigned</CardTitle>
            <CardDescription>
              You are not assigned to any department. Please contact a platform administrator.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">
              Department admins should be automatically assigned to their department.
              If you believe this is an error, please contact support.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!deptDetails) {
    return (
      <div className="space-y-6">
        <div className="flex items-center">
          <Button variant="ghost" onClick={() => router.back()}>
            <ChevronLeft className="mr-2 h-4 w-4" />
            Back
          </Button>
        </div>
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const members = deptDetails.members || [];
  const filteredMembers = userSearchTerm
    ? members.filter(m => m.name?.toLowerCase().includes(userSearchTerm.toLowerCase()) || m.email?.toLowerCase().includes(userSearchTerm.toLowerCase()))
    : members;

  return (
    <div className="space-y-6">
      <div className="flex items-center">
        <Button variant="ghost" onClick={() => router.back()}>
          <ChevronLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
      </div>

      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">{deptDetails.name}</h1>
        {isDeptAdmin && (
          <Badge className={deptDetails.isActive ? "bg-chart-2/20 text-chart-2" : "bg-muted text-muted-foreground"}>
            {deptDetails.isActive ? "Active" : "Inactive"}
          </Badge>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <StatCard title="Total Members" value={members.length} icon={<Users className="h-4 w-4 text-chart-1" />} />
        <StatCard
          title="Department Admins"
          value={members.filter(m => m.role === "admin").length}
          icon={<Shield className="h-4 w-4 text-chart-4" />}
        />
        <StatCard
          title="Active Projects"
          value={listDepartmentProjects?.length || 0}
          icon={<Building className="h-4 w-4 text-chart-2" />}
        />
      </div>

      <Tabs defaultValue="members">
        <TabsList>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="projects">Projects</TabsTrigger>
        </TabsList>

        <TabsContent value="members">
          <Card>
            <CardHeader>
              <CardTitle>Department Members</CardTitle>
              <CardDescription>
                {isPlatformAdmin
                  ? "Manage members for " + (deptDetails?.name || "your department")
                  : "Manage members in your department"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isDeptAdmin && (
                <div className="mb-4">
                  <div className="relative">
                    <Input
                      placeholder="Search members by name or email..."
                      value={userSearchTerm}
                      onChange={(e) => setUserSearchTerm(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                </div>
              )}

              {filteredMembers.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Users className="h-12 w-12 mx-auto mb-2" />
                  <p>No members found</p>
                </div>
              ) : (
                <div className="rounded-md border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Joined</TableHead>
                        {isDeptAdmin && <TableHead>Actions</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredMembers.map((member: any) => (
                        <TableRow key={member.userId}>
                          <td className="font-medium">{member.name || member.email}</td>
                          <td>{member.email}</td>
                          <td>
                            <Badge className={member.role === "admin" ? "bg-chart-4/20 text-chart-4" : "bg-muted text-muted-foreground"}>
                              {member.role === "admin" ? "Admin" : "Member"}
                            </Badge>
                          </td>
                          <td>{new Date(member.joinedAt).toLocaleDateString()}</td>
                          {isDeptAdmin && (
                            <td>
                              <div className="flex gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    navigator.clipboard.writeText(member.userId);
                                    alert("User ID copied");
                                  }}
                                >
                                  <Copy className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setMemberToRemove(member.userId)}
                                >
                                  <UserMinus className="h-4 w-4" />
                                </Button>
                              </div>
                            </td>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              {isDeptAdmin && (
                <div className="mt-4 pt-4 border-t">
                  <h4 className="text-sm font-medium mb-2">Add Member</h4>
                  <div className="flex flex-wrap gap-2 items-end">
                    <div className="space-y-1">
                      <Label className="text-xs">User ID</Label>
                      <Input
                        value={newMemberUserId}
                        onChange={(e) => setNewMemberUserId(e.target.value)}
                        placeholder="user_abc123..."
                        className="w-64"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Role</Label>
                      <Select value={newMemberRole} onValueChange={(v: any) => setNewMemberRole(v)}>
                        <SelectTrigger className="w-32">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="admin">Admin</SelectItem>
                          <SelectItem value="member">Member</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <Button onClick={handleAddMember} disabled={!newMemberUserId.trim()}>
                      <Plus className="h-4 w-4 mr-2" />
                      Add
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="projects">
          <Card>
            <CardHeader>
              <CardTitle>Department Projects</CardTitle>
              <CardDescription>
                Projects assigned to {deptDetails.name}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {listDepartmentProjects?.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Building className="h-12 w-12 mx-auto mb-2" />
                  <p>No projects assigned to this department</p>
                </div>
              ) : (
                <div className="grid gap-4">
                  {listDepartmentProjects?.map((project: any) => (
                    <Card key={project._id}>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-base">{project.name}</CardTitle>
                        <CardDescription>Status: {project.status}</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm text-muted-foreground">{project.description}</p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}