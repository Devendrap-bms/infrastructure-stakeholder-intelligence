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
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { useEffect } from "react";

function formatDate(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleDateString();
}

const PRIORITY_STYLES: Record<string, string> = {
  high: "bg-destructive/20 text-destructive",
  medium: "bg-chart-3/20 text-chart-3",
  low: "bg-chart-2/20 text-chart-2",
};

function PriorityBadge({ priority }: { priority: string }) {
  return (
    <Badge className={PRIORITY_STYLES[priority as keyof typeof PRIORITY_STYLES] || PRIORITY_STYLES.medium}>
      {priority}
    </Badge>
  );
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

function ConcernRow({ concern }: { concern: any }) {
  return (
    <TableRow>
      <td className="font-medium">{concern.title}</td>
      <td>
        <Badge variant="outline" className="capitalize">
          {concern.category || "unclassified"}
        </Badge>
      </td>
      <td>
        {concern.entities?.locations?.[0] ||
          concern.entities?.stakeholders?.[0] ||
          concern.entities?.infrastructureTypes?.[0] ||
          "-"}
      </td>
      <td>{concern.frequency}</td>
      <td>
        <PriorityBadge priority={concern.priorityLevel || "medium"} />
      </td>
      <td>{concern.confidenceAvg ? `${Math.round(concern.confidenceAvg * 100)}%` : "-"}</td>
      <td>
        {concern.feedbackIds?.length || 0} feedback items
      </td>
    </TableRow>
  );
}

export default function ConcernsPage() {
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
          <h1 className="text-2xl font-bold">Concerns</h1>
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
  const projects = useQuery(api.projects.listProjects);

  if (!projects) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Concerns</h1>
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

  // Collect concerns from all projects
  const allConcerns: any[] = [];

  for (const project of projectList) {
    const concerns = useQuery(
      api.citizen_feedback.getGroupedConcerns,
      project ? { projectId: project._id, limit: 20 } : { projectId: "" as any, limit: 20 }
    );

    if (concerns?.concerns) {
      for (const c of concerns.concerns) {
        const existing = allConcerns.find((item: any) => item.concernId === c.concernId);
        if (!existing) {
          allConcerns.push(c);
        }
      }
    }
  }

  const highCount = allConcerns.filter((c: any) => c.priorityLevel === "high").length;
  const mediumCount = allConcerns.filter((c: any) => c.priorityLevel === "medium").length;
  const lowCount = allConcerns.filter((c: any) => c.priorityLevel === "low").length;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Concerns Analysis</h1>
        <Button variant="outline" onClick={() => router.push("/dashboard")}>
          Dashboard
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard
          title="High Priority"
          value={highCount}
          icon={<AlertTriangle className="h-4 w-4 text-destructive" />}
        />
        <StatCard
          title="Medium Priority"
          value={mediumCount}
          icon={<AlertTriangle className="h-4 w-4 text-chart-3" />}
        />
        <StatCard
          title="Low Priority"
          value={lowCount}
          icon={<AlertTriangle className="h-4 w-4 text-chart-2" />}
        />
        <StatCard
          title="Total Concerns"
          value={allConcerns.length}
          icon={<TrendingUp className="h-4 w-4 text-primary" />}
        />
      </div>

      {allConcerns.length === 0 ? (
        <div className="text-center py-12">
          <AlertTriangle className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <p className="text-muted-foreground mb-2">No concerns identified yet</p>
          <p className="text-sm text-muted-foreground">
            Concerns are identified from citizen feedback analysis through the ML service.
          </p>
        </div>
      ) : (
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Frequency</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Confidence</TableHead>
                <TableHead>Evidence</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {allConcerns.map((concern) => (
                <ConcernRow key={concern.concernId} concern={concern} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}