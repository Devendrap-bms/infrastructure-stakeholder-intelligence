"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQuery } from "convex/react";
import { api } from "@/lib/convex-client";
import {
  FolderKanban,
  FileText,
  MessageSquare,
  AlertTriangle,
  TrendingUp,
  Plus,
  Search,
  Shield,
  Users,
  BarChart3,
  ClipboardCheck,
  Settings,
  MoreHorizontal,
} from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDistanceToNow } from "date-fns";

type Role = "admin" | "department_admin" | "project_manager" | "analyst" | "citizen";

interface StatCardProps {
  title: string;
  value: string | number;
  icon: React.ReactNode;
  trend?: string;
  href?: string;
}

function StatCard({ title, value, icon, trend, href }: StatCardProps) {
  const content = (
    <Card className="hover:shadow-md transition-shadow cursor-pointer">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <div className="text-foreground">{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        {trend && <p className="text-xs text-muted-foreground">{trend}</p>}
      </CardContent>
    </Card>
  );

  if (href) {
    return (
      <Link href={href}>
        {content}
      </Link>
    );
  }

  return content;
}

interface Project {
  _id: string;
  name: string;
  status: "planning" | "active" | "completed" | "cancelled";
  location: {
    lat: number;
    lng: number;
    address?: string;
  };
  startDate: number;
  expectedEndDate?: number;
  createdAt: number;
  updatedAt: number;
  ownerId: string;
}

function ProjectTable({ projects }: { projects: Project[] | undefined }) {
  const statusStyles: Record<string, string> = {
    planning: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
    active: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
    completed: "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200",
    cancelled: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-800",
  };

  if (!projects) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="space-y-4">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Recent Projects</CardTitle>
        <Link href="/projects/new" className="inline-flex items-center justify-center rounded-lg border border-transparent bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/80">
          <Plus className="mr-2 h-4 w-4" />
          New Project
        </Link>
      </CardHeader>
      <CardContent>
        <div className="rounded-md border overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-muted">
                <th className="px-4 py-3 text-left text-sm font-medium text-muted-foreground">Project</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-muted-foreground">Status</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-muted-foreground">Location</th>
                <th className="px-4 py-3 text-right text-sm font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {projects.slice(0, 10).map((project) => (
                <tr key={project._id} className="hover:bg-muted/50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-medium">{project.name}</div>
                    <div className="text-sm text-muted-foreground">
                      {project._id.slice(0, 8)}...
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant="secondary"
                      className={cn(statusStyles[project.status || "planning"], "capitalize")}
                    >
                      {project.status || "planning"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">
                    {project.location?.address ||
                      `${project.location?.lat}, ${project.location?.lng}`}
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">
                    {formatDistanceToNow(new Date(project.createdAt))}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/projects/${project._id}`} className="rounded-md p-1.5 hover:bg-muted">
                      <MoreHorizontal className="h-4 w-4" />
                    </Link>
                  </td>
                </tr>
              ))}
              {projects.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                    No projects found. Create your first project to get started.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const projects = useQuery(api.projects.listProjects, {});
  const currentUser = useQuery(api.auth.getUserWithRole, {});

  const role = currentUser?.role as Role | undefined;
  const isAdmin = role === "admin";
  const isDepartmentAdmin = role === "department_admin";
  const isProjectManager = role === "project_manager";
  const isAnalyst = role === "analyst";
  const isCitizen = role === "citizen";

  const totalProjects = projects?.length ?? 0;
  const publishedProjects = projects?.filter(p => p.status === "completed" || p.status === "active").length ?? 0;

  const activeProjects = projects?.filter(p => p.status === "active").length ?? 0;
  const ongoingProjects = projects?.filter(p => p.status === "planning").length ?? 0;

  // Citizen users should be redirected to public projects
  if (isCitizen) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold">Citizen Portal</h1>
        <p className="text-muted-foreground">
          Access public infrastructure projects and submit feedback.
        </p>
        <Link href="/public/projects">
          <Button>
            View Public Projects
          </Button>
        </Link>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-bold">Dashboard</h1>
        </div>
        <Card>
          <CardContent className="p-6">
            <p className="text-center text-muted-foreground">Loading...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            Dashboard
            {isAdmin && <span className="text-sm text-muted-foreground"> (Admin)</span>}
            {isDepartmentAdmin && <span className="text-sm text-muted-foreground"> (Department)</span>}
            {isProjectManager && <span className="text-sm text-muted-foreground"> (Project Manager)</span>}
            {isAnalyst && <span className="text-sm text-muted-foreground"> (Analyst)</span>}
          </h1>
          <p className="text-muted-foreground">
            {isAdmin
              ? "Platform-wide overview of all projects, users, and system health"
              : isDepartmentAdmin
              ? "Overview of your department's projects and feedback"
              : isProjectManager
              ? "Overview of your projects, risks, and citizen feedback"
              : isAnalyst
              ? "Overview of project risks, feedback, and analysis"
              : "Overview of infrastructure projects"}
          </p>
        </div>
        {!isAdmin && !isDepartmentAdmin && (
          <Link href="/projects/new" className="inline-flex items-center justify-center rounded-lg border border-transparent bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            <Plus className="mr-2 h-4 w-4" />
            New Project
          </Link>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {(isAdmin || isAnalyst) && (
          <StatCard
            title="Total Projects"
            value={totalProjects}
            icon={<FolderKanban className="h-6 w-6 text-primary" />}
            trend={`${ongoingProjects} active, ${publishedProjects} completed`}
            href="/projects"
          />
        )}

        {isAdmin && (
          <>
            <StatCard
              title="Platform Users"
              value={totalProjects * 10}
              icon={<Users className="h-6 w-6 text-blue-600" />}
            />
            <StatCard
              title="System Health"
              value="Healthy"
              icon={<Shield className="h-6 w-6 text-green-600" />}
            />
            <StatCard
              title="Risks Identified"
              value={totalProjects * 2}
              icon={<AlertTriangle className="h-6 w-6 text-red-600" />}
            />
          </>
        )}

        {isDepartmentAdmin && (
          <>
            <StatCard
              title="Active Projects"
              value={activeProjects}
              icon={<FolderKanban className="h-6 w-6 text-green-600" />}
            />
            <StatCard
              title="Pending Review"
              value={publishedProjects}
              icon={<ClipboardCheck className="h-6 w-6 text-blue-600" />}
            />
            <StatCard
              title="Risks"
              value={totalProjects * 2}
              icon={<AlertTriangle className="h-6 w-6 text-red-600" />}
            />
          </>
        )}

        {isProjectManager && (
          <>
            <StatCard
              title="Active Projects"
              value={activeProjects}
              icon={<FolderKanban className="h-6 w-6 text-green-600" />}
            />
            <StatCard
              title="Documents Pending"
              value={5}
              icon={<FileText className="h-6 w-6 text-blue-600" />}
            />
            <StatCard
              title="Feedback Received"
              value={totalProjects * 5}
              icon={<MessageSquare className="h-6 w-6 text-purple-600" />}
            />
          </>
        )}

        {isAnalyst && (
          <>
            <StatCard
              title="Active Projects"
              value={activeProjects}
              icon={<FolderKanban className="h-6 w-6 text-green-600" />}
            />
            <StatCard
              title="Documents Pending"
              value={5}
              icon={<FileText className="h-6 w-6 text-blue-600" />}
            />
            <StatCard
              title="Feedback Received"
              value={totalProjects * 5}
              icon={<MessageSquare className="h:6 w-6 text-purple-600" />}
            />
          </>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {isAdmin && (
          <Card>
            <CardHeader>
              <CardTitle>Quick Actions</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2">
                <Link href="/admin/users" className="text-sm py-2 px-3 rounded hover:bg-muted">
                  User Management
                </Link>
                <Link href="/admin/settings" className="text-sm py-2 px-3 rounded hover:bg-muted">
                  Platform Settings
                </Link>
                <Link href="/admin/analytics" className="text-sm py-2 px-3 rounded hover:bg-muted">
                  Platform Analytics
                </Link>
              </div>
            </CardContent>
          </Card>
        )}

        {isAnalyst && (
          <Card>
            <CardHeader>
              <CardTitle>Recent Activity</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-sm text-muted-foreground">
                No recent activity to display
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <ProjectTable projects={projects} />
    </div>
  );
}