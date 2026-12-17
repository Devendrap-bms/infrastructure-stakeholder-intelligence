"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  FolderKanban,
  FileText,
  MessageSquare,
  AlertTriangle,
  Plus,
  Search,
  Filter,
  MoreHorizontal,
} from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/lib/convex-client";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDistanceToNow } from "date-fns";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

function formatDate(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleDateString();
}

interface ProjectTableProps {
  projects: any[] | undefined;
}

function ProjectTable({ projects }: ProjectTableProps) {
  const statusStyles: Record<string, string> = {
    planning: "bg-chart-1/20 text-chart-1",
    active: "bg-chart-2/20 text-chart-2",
    completed: "bg-secondary/20 text-secondary",
    cancelled: "bg-destructive/20 text-destructive",
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Projects</CardTitle>
        <Link href="/projects/new" className="inline-flex items-center justify-center rounded-lg border border-transparent bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          <Plus className="mr-2 h-4 w-4" />
          New Project
        </Link>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-2 mb-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search projects..."
              className="w-full pl-10 pr-4 py-2 border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <button className="inline-flex items-center justify-center rounded-lg border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Filter className="mr-2 h-4 w-4" />
            Filters
          </button>
        </div>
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
              {projects?.map((project) => (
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
                    {formatDate(project.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/projects/${project._id}`} className="rounded-md p-1.5 hover:bg-muted">
                      <MoreHorizontal className="h-4 w-4" />
                    </Link>
                  </td>
                </tr>
              ))}
              {(!projects || projects.length === 0) && (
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

export default function ProjectsPage() {
  const router = useRouter();

  // Get current user role
  const currentUser = useQuery(api.auth.getUserWithRole, {});
  const role = currentUser?.role as string | undefined;
  const isCitizen = role === "citizen";

  // Redirect citizens to public projects
  useEffect(() => {
    if (isCitizen) {
      router.push("/public/projects");
    }
  }, [isCitizen, router]);

  const projects = useQuery(api.projects.listProjects, {});

  // Show loading for citizens while redirecting (or for other roles while loading)
  if (!currentUser || isCitizen) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Projects</h1>
            <p className="text-muted-foreground">
              View and manage your infrastructure projects
            </p>
          </div>
        </div>
        <Card>
          <CardContent className="p-6">
            <div className="grid gap-4 md:grid-cols-5">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <div className="space-y-4">
              <Skeleton className="h-96 w-full" />
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Projects</h1>
          <p className="text-muted-foreground">
            View and manage your infrastructure projects
          </p>
        </div>
        <Link href="/projects/new" className="inline-flex items-center justify-center rounded-lg border border-transparent bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          <Plus className="mr-2 h-4 w-4" />
          New Project
        </Link>
      </div>

      <ProjectTable projects={projects} />
    </div>
  );
}