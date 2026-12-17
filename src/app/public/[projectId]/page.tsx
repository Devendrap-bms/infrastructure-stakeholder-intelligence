"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useQuery } from "convex/react";
import { api } from "@/lib/convex-client";
import { useParams, useRouter } from "next/navigation";
import { Calendar, MapPin, ExternalLink, AlertTriangle } from "lucide-react";
import Link from "next/link";
import { cn } from "cn";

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

export default function PublicProjectPage() {
  const params = useParams() as { projectId: string };
  const router = useRouter();

  const project = useQuery(api.projects.getPublishedProject, {
    projectId: params.projectId as any,
  });

  if (!project) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Card className="w-full max-w-2xl">
          <CardContent className="p-8 text-center">
            <AlertTriangle className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h1 className="text-2xl font-bold mb-2">Project Not Found</h1>
            <p className="text-muted-foreground mb-4">
              This project either doesn't exist or is not publicly available.
            </p>
            <Link href="/public/projects">
              <Button variant="outline">
                Browse Other Projects
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => router.back()}>
          <ExternalLink className="h-4 w-4 rotate-180 mr-2" />
          Back
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-2xl">{project.name}</CardTitle>
              <CardDescription>
                {project.publicationStatus === "published" ? "Publicly available" : "Published"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-medium text-muted-foreground mb-2">Description</h3>
                  <p className="text-base">
                    {project.description || "No description available"}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    <span>
                      {project.location?.address ||
                        `${project.location?.lat}, ${project.location?.lng}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span>
                      Start Date: {formatDate(project.startDate)}
                    </span>
                  </div>
                  {project.expectedEndDate && (
                    <div className="flex items-center gap-2 md:col-span-2">
                      <Calendar className="h-4 w-4 text-muted-foreground" />
                      <span>
                        Expected End: {formatDate(project.expectedEndDate)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Badge className={cn(statusStyles[project.status || "planning"], "capitalize")}>
                    {project.status || "planning"}
                  </Badge>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Project Status</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div>
                  <p className="text-sm text-muted-foreground">Status</p>
                  <p className="font-medium capitalize">{project.status || "planning"}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Published</p>
                  <p className="font-medium">{formatDate(project.updatedAt)}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Quick Actions</CardTitle>
            </CardHeader>
            <CardContent>
              <Link href={`/public/${project._id}/feedback`}>
                <Button className="w-full" size="lg">
                  Submit Feedback
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="flex justify-center">
        <Link href="/public/projects">
          <Button variant="outline">
            <ExternalLink className="h-4 w-4 mr-2 rotate-180" />
            Browse All Projects
          </Button>
        </Link>
      </div>
    </div>
  );
}