"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useQuery } from "convex/react";
import { api } from "@/lib/convex-client";
import { useRouter } from "next/navigation";
import {
  MessageSquare,
  AlertTriangle,
  CheckCircle,
  XCircle,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import Link from "next/link";
import { Button } from "@/components/ui/button";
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

export default function MyFeedbackPage() {
  const router = useRouter();

  // Get user info
  const currentUser = useQuery(api.auth.getUserWithRole, {});
  const role = currentUser?.role as string | undefined;
  const isCitizen = role === "citizen";

  // Redirect non-citizens to dashboard (using useEffect to avoid SSR issue)
  useEffect(() => {
    if (!isCitizen && currentUser) {
      router.push("/dashboard");
    }
  }, [isCitizen, currentUser, router]);

  // Show loading or unauthorized state
  if (!currentUser) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">My Feedback</h1>
        </div>
        <Card>
          <CardContent className="p-6 text-center">
            <p className="text-muted-foreground">Please sign in to view your feedback.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isCitizen === false) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">My Feedback</h1>
        </div>
        <Card>
          <CardContent className="p-6 text-center">
            <p className="text-muted-foreground">Please sign in as a citizen to view your feedback.</p>
            <Button onClick={() => router.push("/auth/login")} className="mt-4">
              Sign In
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Get citizen's own feedback
  const myFeedback = useQuery(
    api.citizen_feedback.listMyFeedback,
    currentUser ? { limit: 50 } : "skip"
  );

  if (!myFeedback) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">My Feedback</h1>
        </div>
        <div className="grid gap-4 md:grid-cols-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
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

  const feedbackCounts = {
    total: myFeedback.length,
    pending: myFeedback.filter((f: any) => f.classificationStatus === "pending").length,
    completed: myFeedback.filter((f: any) => f.classificationStatus === "completed").length,
    flagged: myFeedback.filter((f: any) => f.humanReviewStatus === "flagged").length,
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">My Feedback</h1>
        <Button variant="outline" onClick={() => router.push("/dashboard")}>
          Dashboard
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard
          title="Total Feedback"
          value={feedbackCounts.total}
          icon={<MessageSquare className="h-4 w-4 text-primary" />}
        />
        <StatCard
          title="Pending Review"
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

      {myFeedback.length === 0 ? (
        <div className="text-center py-12">
          <MessageSquare className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <p className="text-muted-foreground mb-2">No feedback submitted yet</p>
          <Link href="/public/projects" className="inline-block underline hover:no-underline">
            Browse projects to submit feedback
          </Link>
        </div>
      ) : (
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Confidence</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Submitted</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {myFeedback.slice(0, 20).map((fb: any) => (
                <TableRow key={fb._id}>
                  <td className="font-medium">
                    {fb.projectId ? `${fb.projectId.slice(0, 8)}...` : "N/A"}
                  </td>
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
                  <td>{formatDate(fb.submittedAt)}</td>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}