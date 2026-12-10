"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/lib/convex-client";
import { useRouter } from "next/navigation";
import {
  Users,
  UserCheck,
  UserX,
  Shield,
  Settings,
  Filter,
  ShieldPlus,
  Building,
  Copy,
  Plus,
  AlertTriangle,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState } from "react";

const ROLES = [
  { value: "admin", label: "Platform Administrator", color: "bg-purple-100 text-purple-800" },
  { value: "department_admin", label: "Department Administrator", color: "bg-blue-100 text-blue-800" },
  { value: "project_manager", label: "Project Manager", color: "bg-green-100 text-green-800" },
  { value: "analyst", label: "Analyst/Reviewer", color: "bg-orange-100 text-orange-600" },
  { value: "citizen", label: "Citizen", color: "bg-gray-100 text-gray-600" },
];

function StatCard({ title, value, icon, className }: { title: string; value: number | string; icon: React.ReactNode; className?: string }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <div className={className ?? ""}>{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
      </CardContent>
    </Card>
  );
}

function UserRoleAssignment({ currentUserId, disabled }: { currentUserId: string; disabled?: boolean }) {
  const assignRole = useMutation(api.users.assignRole);
  const [targetUserId, setTargetUserId] = useState("");
  const [selectedRole, setSelectedRole] = useState("analyst");
  const [loading, setLoading] = useState(false);

  const handleAssign = async () => {
    if (!targetUserId.trim()) {
      alert("User ID is required");
      return;
    }
    if (targetUserId === currentUserId) {
      alert("Cannot change your own role");
      return;
    }

    setLoading(true);
    try {
      await assignRole({ userId: targetUserId as any, role: selectedRole as any });
      alert(`Role '${ROLES.find(r => r.value === selectedRole)?.label}' assigned successfully`);
      setTargetUserId("");
    } catch (e) {
      alert("Failed to assign role: " + (e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3 pt-4 border-t">
      <h4 className="text-sm font-medium">Assign Role to User</h4>
      <div className="flex flex-wrap gap-2 items-end">
        <div className="space-y-1">
          <Label className="text-xs">Target User ID</Label>
          <Input
            value={targetUserId}
            onChange={(e) => setTargetUserId(e.target.value)}
            placeholder="user_abc123..."
            className="w-64"
            disabled={disabled}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">New Role</Label>
          <Select value={selectedRole} onValueChange={setSelectedRole} disabled={disabled}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROLES.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={handleAssign} disabled={loading || disabled}>
          {loading ? "Assigning..." : "Assign Role"}
        </Button>
      </div>
    </div>
  );
}

function DepartmentManagement({ departments, loadingDepartments }: { departments: any[]; loadingDepartments: boolean }) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newDepartmentName, setNewDepartmentName] = useState("");
  const [newDepartmentCode, setNewDepartmentCode] = useState("");
  const [newDepartmentDesc, setNewDepartmentDesc] = useState("");
  const [creatingDept, setCreatingDept] = useState(false);
  const createDepartment = useMutation(api.departments.createDepartment);

  const handleCreateDepartment = async () => {
    setCreatingDept(true);
    try {
      await createDepartment({ name: newDepartmentName, description: newDepartmentDesc, code: newDepartmentCode });
      alert("Department created successfully");
      setShowCreateForm(false);
      setNewDepartmentName("");
      setNewDepartmentCode("");
      setNewDepartmentDesc("");
      window.location.reload();
    } catch (e) {
      alert("Failed to create department: " + (e as Error).message);
    } finally {
      setCreatingDept(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Department Management</CardTitle>
          <CardDescription>
            Create and manage departments for organization-level scoping
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex justify-between items-center mb-4">
            <Button onClick={() => setShowCreateForm(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Create Department
            </Button>
          </div>

          {loadingDepartments ? (
            <Skeleton className="h-48 w-full" />
          ) : departments.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Building className="h-12 w-12 mx-auto mb-2" />
              <p>No departments created yet</p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {departments.map((dept: any) => (
                <Card key={dept._id}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{dept.name}</CardTitle>
                    <CardDescription>Code: {dept.code}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="text-sm text-muted-foreground">
                      <p>{dept.description}</p>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {showCreateForm && (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Create New Department</CardTitle>
            <CardDescription>
              Departments provide organization-level scoping for projects and users.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Department Name</Label>
              <Input value={newDepartmentName} onChange={(e) => setNewDepartmentName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Department Code</Label>
              <Input value={newDepartmentCode} onChange={(e) => setNewDepartmentCode(e.target.value)} placeholder="e.g., PWD, IRRIGATION" />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Input value={newDepartmentDesc} onChange={(e) => setNewDepartmentDesc(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setShowCreateForm(false)}>Cancel</Button>
              <Button onClick={handleCreateDepartment} disabled={creatingDept || !newDepartmentName || !newDepartmentCode}>
                {creatingDept ? "Creating..." : "Create"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}

export default function AdminPage() {
  const router = useRouter();

  // Get current user with role
  const currentUser = useQuery(api.auth.getUserWithRole, {});

  // Get all users (admin only)
  const allUsers = useQuery(api.users.listUsers, {});
  const users = allUsers || [];

  // Get all departments (public view is always allowed)
  const departments = useQuery(api.departments.listDepartments, {}) || [];

  // Role assignment mutation
  const assignRole = useMutation(api.users.assignRole);
  const assignDepartmentToUser = useMutation(api.users.assignDepartmentToUser);
  const removeDepartmentFromUser = useMutation(api.users.removeDepartmentFromUser);
  const updateUserAccountStatus = useMutation(api.users.updateUserAccountStatus);

  // Search state for users
  const [userSearchTerm, setUserSearchTerm] = useState("");

  // Department assignment state
  const [deptAssignUserId, setDeptAssignUserId] = useState<string | null>(null);
  const [deptSelectValue, setDeptSelectValue] = useState<string>("");

  // Account status dialog state
  const [statusUserId, setStatusUserId] = useState<string | null>(null);
  const [showStatusDialog, setShowStatusDialog] = useState(false);

  // Filter users by search term
  const filteredUsers = userSearchTerm
    ? users.filter(u => u.name?.toLowerCase().includes(userSearchTerm.toLowerCase()) || u.email?.toLowerCase().includes(userSearchTerm.toLowerCase()))
    : users;

  // Get user's department name
  const getDepartmentName = (deptId: string | undefined) => {
    if (!deptId) return "None";
    const dept = departments.find(d => d._id === deptId);
    return dept?.name || "Unknown";
  };

  // Get stats by role
  const roleCounts = ROLES.reduce((acc, r) => {
    acc[r.value] = users.filter(u => u.role === r.value).length;
    return acc;
  }, {} as Record<string, number>);

  if (!currentUser) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Administration</h1>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      </div>
    );
  }

  // Check if current user is admin
  if (currentUser.role !== "admin") {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Administration</h1>
        </div>
        <Card>
          <CardContent className="pt-6 text-center">
            <Shield className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground mb-2">Access Denied</p>
            <p className="text-sm text-muted-foreground">
              Admin access required to view this page.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Administration</h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => router.push("/dashboard")}>
            Dashboard
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <StatCard
          title="Total Users"
          value={users.length}
          icon={<Users className="h-4 w-4 text-blue-600" />}
        />
        <StatCard
          title="Total Departments"
          value={departments.length}
          icon={<Building className="h-4 w-4 text-green-600" />}
        />
        <StatCard
          title="Pending Actions"
          value="0"
          icon={<AlertTriangle className="h-4 w-4 text-orange-600" />}
        />
        <StatCard
          title="Admins"
          value={roleCounts.admin || 0}
          icon={<Shield className="h-4 w-4 text-purple-600" />}
        />
        <StatCard
          title="Department Admins"
          value={roleCounts.department_admin || 0}
          icon={<ShieldPlus className="h-4 w-4 text-blue-600" />}
        />
        <StatCard
          title="Blocked Users"
          value={users.filter(u => u.isBlocked).length}
          icon={<UserX className="h-4 w-4 text-red-600" />}
        />
      </div>

      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users">User Management</TabsTrigger>
          <TabsTrigger value="departments">Department Management</TabsTrigger>
        </TabsList>

        <TabsContent value="users">
          <Card>
            <CardHeader>
              <CardTitle>User Management</CardTitle>
              <CardDescription>
                View, search, and manage user accounts and roles.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="mb-4">
                <div className="relative">
                  <Filter className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search users by name or email..."
                    value={userSearchTerm}
                    onChange={(e) => setUserSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>

              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredUsers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                          No users found
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredUsers.map((user: any) => (
                        <TableRow key={user._id}>
                          <td className="font-medium">
                            {user.name || user.email}
                            {user === currentUser && " (You)"}
                          </td>
                          <td>{user.email}</td>
                          <td>
                            <Badge className={ROLES.find(r => r.value === user.role)?.color || "bg-gray-100 text-gray-600"}>
                              {ROLES.find(r => r.value === user.role)?.label || user.role}
                            </Badge>
                          </td>
                          <td>{getDepartmentName(user.departmentId)}</td>
                          <td>
                            {user.isBlocked ? (
                              <Badge variant="destructive">Blocked</Badge>
                            ) : (
                              <Badge variant="outline" className="text-green-600">Active</Badge>
                            )}
                          </td>
                          <td className="space-x-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                navigator.clipboard.writeText(user._id);
                              }}
                            >
                              <Copy className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setStatusUserId(user._id);
                                setShowStatusDialog(true);
                              }}
                            >
                              <UserX className="h-4 w-4" />
                            </Button>
                          </td>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              <UserRoleAssignment currentUserId={currentUser.subject} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="departments">
          <DepartmentManagement departments={departments} loadingDepartments={false} />
        </TabsContent>
      </Tabs>

      <Card>
        <CardHeader>
          <CardTitle>System Status</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-3">
            <StatCard
              title="Your Role"
              value={currentUser.role === "admin" ? "Admin" : currentUser.role}
              icon={<Shield className="h-4 w-4 text-purple-600" />}
            />
            <StatCard
              title="Status"
              value="Authenticated"
              icon={<UserCheck className="h-4 w-4 text-green-600" />}
            />
            <StatCard
              title="Access Level"
              value="Full Admin"
              icon={<Settings className="h-4 w-4" />}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}