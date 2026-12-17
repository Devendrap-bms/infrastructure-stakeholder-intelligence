"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQuery, useMutation } from "convex/react";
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
  Trophy,
  BarChart3,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

function formatDate(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleDateString();
}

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

export default function PrioritizationPage() {
  const router = useRouter();

  // Get prioritized projects
  const prioritizedProjects = useQuery(api.prioritization.getPrioritizedProjects, { includeDrafts: true });
  const allReviewsData = useQuery(api.prioritization.getAllPriorityReviews, { limit: 50 });
  const allReviews = allReviewsData?.reviews || [];

  if (!prioritizedProjects) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Prioritization</h1>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      </div>
    );
  }

  const projects = prioritizedProjects.projects || [];
  const totalProjects = prioritizedProjects.total || 0;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Project Prioritization</h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => router.push("/dashboard")}>
            Dashboard
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard
          title="Total Projects"
          value={totalProjects}
          icon={<BarChart3 className="h-4 w-4 text-primary" />}
        />
        <StatCard
          title="Ranked"
          value={projects.length}
          icon={<Trophy className="h-4 w-4 text-accent" />}
        />
        <StatCard
          title="Reviewed"
          value={allReviews ? allReviews.length : 0}
          icon={<CheckCircle className="h-4 w-4 text-chart-2" />}
        />
        <StatCard
          title="Generated"
          value={prioritizedProjects.generatedAt ? formatDate(prioritizedProjects.generatedAt) : "N/A"}
          icon={<RefreshCw className="h-4 w-4" />}
        />
      </div>

      {projects.length === 0 ? (
        <div className="text-center py-12">
          <Trophy className="h-12 w-12 mx-auto text-accent mb-4" />
          <p className="text-muted-foreground mb-2">No projects to prioritize</p>
          <p className="text-sm text-muted-foreground">
            Create projects and add documents/feedback to generate prioritization.
          </p>
        </div>
      ) : (
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">Rank</TableHead>
                <TableHead>Project</TableHead>
                <TableHead>Overall Score</TableHead>
                <TableHead>Citizen Demand</TableHead>
                <TableHead>Urgency</TableHead>
                <TableHead>Risk Intelligence</TableHead>
                <TableHead>Feasibility</TableHead>
                <TableHead>Evidence</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {projects.map((project: any) => (
                <TableRow key={project.projectId}>
                  <td className="font-bold text-xl">
                    #{project.rank}
                  </td>
                  <td className="font-medium">{project.projectName}</td>
                  <td className="font-bold text-lg">
                    {project.overallScore?.toFixed(1) || "N/A"}
                  </td>
                  <td>
                    <div className="text-sm">
                      <div className="flex items-center gap-1">
                        <div className="w-16 h-2 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full bg-primary"
                            style={{ width: `${(project.scores?.citizenDemand || 0) * 100}%` }}
                          />
                        </div>
                        <span>{(project.scores?.citizenDemand || 0) * 100}%</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="text-sm">
                      <div className="flex items-center gap-1">
                        <div className="w-16 h-2 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full bg-destructive"
                            style={{ width: `${(project.scores?.urgencyPublicNeed || 0) * 100}%` }}
                          />
                        </div>
                        <span>{(project.scores?.urgencyPublicNeed || 0) * 100}%</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="text-sm">
                      <div className="flex items-center gap-1">
                        <div className="w-16 h-2 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full bg-chart-3"
                            style={{ width: `${(project.scores?.riskIntelligence || 0) * 100}%` }}
                          />
                        </div>
                        <span>{(project.scores?.riskIntelligence || 0) * 100}%</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="text-sm">
                      <div className="flex items-center gap-1">
                        <div className="w-16 h-2 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full bg-chart-2"
                            style={{ width: `${(project.scores?.feasibility || 0) * 100}%` }}
                          />
                        </div>
                        <span>{(project.scores?.feasibility || 0) * 100}%</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="text-sm">
                      <div className="flex items-center gap-1">
                        <div className="w-16 h-2 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full bg-chart-4"
                            style={{ width: `${(project.scores?.evidenceCompleteness || 0) * 100}%` }}
                          />
                        </div>
                        <span>{(project.scores?.evidenceCompleteness || 0) * 100}%</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <Badge variant="outline" className="bg-muted text-muted-foreground capitalize">
                      {project.reviewStatus || "pending"}
                    </Badge>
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