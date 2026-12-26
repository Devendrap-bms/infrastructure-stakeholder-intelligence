"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQuery } from "convex/react";
import { api } from "@/lib/convex-client";
import { useRouter } from "next/navigation";
import {
  FolderKanban,
  FileText,
  Plus,
  ExternalLink,
  CheckCircle,
  XCircle,
  RefreshCw,
  AlertTriangle,
  Users,
  TrendingUp,
  MessageSquare,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { useEffect } from "react";

function formatDate(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleDateString();
}

function StatCard({ title, value, icon }: { title: string; value: number; icon: React.ReactNode }) {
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

export default function FeedbackPage() {
  const router = useRouter();

  // Get current user role
  const currentUser = useQuery(api.auth.getUserWithRole, {});
  const role = currentUser?.role as string | undefined;
  const isCitizen = role === "citizen";

  // Redirect citizens to my-feedback
  useEffect(() => {
    if (isCitizen) {
      router.push("/my-feedback");
    }
  }, [isCitizen, router]);

  // Show loading for citizens while redirecting (or for other roles while loading)
  if (!currentUser || isCitizen) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Feedback</h1>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      </div>
    );
  }

  // Get user's projects
  const projects = useQuery(api.projects.listProjects, {});

  if (!projects) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Feedback</h1>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      </div>
    );
  }

  const projectList = Array.isArray(projects) ? projects.filter(Boolean) : [];

  // Collect feedback from all projects
  const allFeedback: any[] = [];

  for (const project of projectList) {
    if (!project._id) continue;

    const projectFeedback = useQuery(
      api.citizen_feedback.listProjectFeedback,
      { projectId: project._id, limit: 50 }
    );

    if (projectFeedback) {
      for (const fb of projectFeedback) {
        const existing = allFeedback.find((item: any) => item._id === fb._id);
        if (!existing) {
          allFeedback.push({ ...fb, projectName: project.name, projectId: project._id });
        }
      }
    }
  }

  const feedbackCounts = {
    pending: allFeedback.filter((f: any) => f.classificationStatus === "pending").length,
    completed: allFeedback.filter((f: any) => f.classificationStatus === "completed").length,
    flagged: allFeedback.filter((f: any) => f.humanReviewStatus === "flagged").length,
    reviewed: allFeedback.filter((f: any) => f.humanReviewStatus === "reviewed").length,
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Citizen Feedback</h1>
        <Button variant="outline" onClick={() => router.push("/dashboard")}>
          Dashboard
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard
          title="Total Feedback"
          value={allFeedback.length}
          icon={<MessageSquare className="h-4 w-4 text-primary" />}
        />
        <StatCard
          title="Pending Classification"
          value={feedbackCounts.pending}
          icon={<AlertTriangle className="h-4 w-4 text-chart-3" />}
        />
        <StatCard
          title="Classified"
          value={feedbackCounts.completed}
          icon={<CheckCircle className="h-4 w-4 text-chart-2" />}
        />
        <StatCard
          title="Flagged"
          value={feedbackCounts.flagged}
          icon={<XCircle className="h-4 w-4 text-destructive" />}
        />
      </div>

      {allFeedback.length === 0 ? (
        <div className="text-center py-12">
          <MessageSquare className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <p className="text-muted-foreground mb-2">No feedback received yet</p>
          <p className="text-sm text-muted-foreground">
            Citizen feedback appears here after submission on published projects.
          </p>
        </div>
      ) : (
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Confidence</TableHead>
                <TableHead>Classification</TableHead>
                <TableHead>Review</TableHead>
                <TableHead>Submitted</TableHead>
                <TableHead>Preview</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {allFeedback.slice(0, 20).map((fb) => (
                <TableRow key={fb._id}>
                  <td className="font-medium">{fb.projectName}</td>
                  <td>
                    <Badge variant="outline" className="capitalize">
                      {fb.category || "unclassified"}
                    </Badge>
                  </td>
                  <td>{fb.confidence ? `${Math.round(fb.confidence * 100)}%` : "-"}</td>
                  <td>
                    <Badge
                      variant={fb.classificationStatus === "completed" ? "default" : "outline"}
                      className={
                        fb.classificationStatus === "completed"
                          ? "bg-chart-2/20 text-chart-2"
                          : "bg-chart-3/20 text-chart-3"
                      }
                    >
                      {fb.classificationStatus || "pending"}
                    </Badge>
                  </td>
                  <td>
                    {fb.humanReviewStatus === "reviewed" && (
                      <Badge className="bg-chart-2/20 text-chart-2">
                        <CheckCircle className="h-3 w-3 mr-1" />
                        Reviewed
                      </Badge>
                    )}
                    {fb.humanReviewStatus === "flagged" && (
                      <Badge className="bg-destructive/20 text-destructive">
                        <XCircle className="h-3 w-3 mr-1" />
                        Flagged
                      </Badge>
                    )}
                    {fb.humanReviewStatus === "pending" && (
                      <Badge variant="outline" className="bg-chart-3/20 text-chart-3">
                        Pending
                      </Badge>
                    )}
                  </td>
                  <td>{formatDate(fb.submittedAt)}</td>
                  <td className="max-w-xs truncate">
                    <Button variant="ghost" size="sm" onClick={() => router.push(`/feedback/${fb._id}`)}>
                      {fb.content?.slice(0, 50)}...
                    </Button>
                  </td>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}