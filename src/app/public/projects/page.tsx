"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/lib/convex-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "cn";
import { Search } from "lucide-react";

function formatDate(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleDateString();
}

const statusStyles: Record<string, string> = {
  planning: "bg-chart-1/20 text-chart-1",
  active: "bg-chart-2/20 text-chart-2",
  completed: "bg-secondary/20 text-secondary",
  cancelled: "bg-destructive/20 text-destructive",
};

export default function PublicProjectsPage() {
  const projects = useQuery(api.projects.listPublishedProjects, {});
  const [searchTerm, setSearchTerm] = useState("");

  if (!projects) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold">Public Projects</h1>
        <Card>
          <CardContent className="p-6">
            <div className="grid gap-4 md:grid-cols-5">
              <div className="h-12 w-full animate-pulse bg-muted rounded" />
              <div className="h-12 w-full animate-pulse bg-muted rounded" />
              <div className="h-12 w-full animate-pulse bg-muted rounded" />
              <div className="h-12 w-full animate-pulse bg-muted rounded" />
              <div className="h-12 w-full animate-pulse bg-muted rounded" />
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const filteredProjects = projects.filter((project) =>
    project.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    project.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Public Projects</h1>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search projects..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="pl-10"
        />
      </div>

      {filteredProjects.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-center">
            <p className="text-muted-foreground">No published projects found.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredProjects.map((project) => (
            <Card key={project._id} className="hover:shadow-md transition-shadow">
              <CardHeader>
                <CardTitle>
                  <Link href={`/public/${project._id}/feedback`} className="hover:underline">
                    {project.name}
                  </Link>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                  {project.description || "No description available"}
                </p>
                <div className="flex flex-wrap gap-2 mb-4">
                  <Badge
                    className={cn(statusStyles[project.status || "planning"], "capitalize")}
                  >
                    {project.status || "planning"}
                  </Badge>
                </div>
                <div className="text-xs text-muted-foreground">
                  {project.publicationStatus === "published" ? "Published" : "Draft"}
                </div>
                {project.createdAt && (
                  <div className="text-xs text-muted-foreground">
                    Updated: {formatDate(project.updatedAt)}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="flex justify-center">
        <Link href="/">
          <Button variant="outline">Back to Home</Button>
        </Link>
      </div>
    </div>
  );
}