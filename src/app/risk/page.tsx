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
  Shield,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

const RISK_LEVELS = [
  { value: "critical", label: "Critical", color: "bg-destructive/20 text-destructive" },
  { value: "high", label: "High", color: "bg-chart-5/20 text-chart-5" },
  { value: "medium", label: "Medium", color: "bg-chart-3/20 text-chart-3" },
  { value: "low", label: "Low", color: "bg-chart-2/20 text-chart-2" },
  { value: "INSUFFICIENT_DATA", label: "Insufficient Data", color: "bg-muted text-muted-foreground" },
];

const RISK_STATUSES = [
  { value: "PENDING_REVIEW", label: "Pending Review", color: "bg-chart-3/20 text-chart-3" },
  { value: "ACCEPTED", label: "Accepted", color: "bg-chart-2/20 text-chart-2" },
  { value: "REJECTED", label: "Rejected", color: "bg-destructive/20 text-destructive" },
  { value: "UNRESOLVED", label: "Unresolved", color: "bg-accent/20 text-accent" },
];

function StatCard({ title, value, icon, color }: { title: string; value: number; icon: React.ReactNode; color?: string }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <div className={color || "text-primary"}>{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold text-card-foreground">{value}</div>
      </CardContent>
    </Card>
  );
}

function formatDate(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleDateString();
}

function RiskCard({ risk, onClick }: { risk: any; onClick: () => void }) {
  const riskLevel = RISK_LEVELS.find(r => r.value === risk.riskLevel);
  const riskStatus = RISK_STATUSES.find(s => s.value === risk.status);

  return (
    <Card onClick={onClick} className="cursor-pointer hover:shadow-md transition-shadow">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{risk.title}</CardTitle>
        <CardDescription className="text-xs">
          <Badge className={`${riskLevel?.color || "bg-gray-100 text-gray-600"} text-xs`}>
            {riskLevel?.label || "Unknown"}
          </Badge>
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="text-xs text-muted-foreground space-y-1">
          <div>
            <span className="font-medium">Category: </span>
            <Badge variant="outline" className="capitalize text-xs">
              {risk.category}
            </Badge>
          </div>
          <div>
            <span className="font-medium">Status: </span>
            <Badge className={`${riskStatus?.color || "bg-gray-100 text-gray-600"} text-xs`}>
              {riskStatus?.label || "Unknown"}
            </Badge>
          </div>
          <div>
            <span className="text-muted-foreground">
              {risk.description?.slice(0, 80)}
              {risk.description?.length > 80 ? "..." : ""}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function RiskPage() {
  const router = useRouter();

  // Get user's projects
  const projects = useQuery(api.projects.listProjects);

  if (!projects) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Risks</h1>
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

  // Collect risks from all projects
  const allRisks: any[] = [];

  for (const project of projectList) {
    if (!project._id) continue;

    const projectRisks = useQuery(
      api.risk.getRisksForProject,
      { projectId: project._id }
    );

    if (projectRisks) {
      for (const risk of projectRisks) {
        const existing = allRisks.find((item: any) => item._id === risk._id);
        if (!existing) {
          allRisks.push(risk);
        }
      }
    }
  }

  const riskCounts = {
    critical: allRisks.filter((r: any) => r.riskLevel === "critical").length,
    high: allRisks.filter((r: any) => r.riskLevel === "high").length,
    medium: allRisks.filter((r: any) => r.riskLevel === "medium").length,
    low: allRisks.filter((r: any) => r.riskLevel === "low").length,
    pending: allRisks.filter((r: any) => r.status === "PENDING_REVIEW").length,
    accepted: allRisks.filter((r: any) => r.status === "ACCEPTED").length,
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Risk Intelligence</h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => router.push("/dashboard")}>
            Dashboard
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="High Priority"
          value={riskCounts.critical + riskCounts.high}
          icon={<ShieldAlert className="h-4 w-4 text-destructive" />}
          color="text-destructive"
        />
        <StatCard
          title="Pending Review"
          value={riskCounts.pending}
          icon={<AlertTriangle className="h-4 w-4 text-chart-3" />}
          color="text-chart-3"
        />
        <StatCard
          title="Medium Priority"
          value={riskCounts.medium}
          icon={<Shield className="h-4 w-4 text-chart-1" />}
          color="text-chart-1"
        />
        <StatCard
          title="Total Risks"
          value={allRisks.length}
          icon={<Shield className="h-4 w-4" />}
        />
      </div>

      {allRisks.length === 0 ? (
        <div className="text-center py-12">
          <Shield className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <p className="text-muted-foreground mb-2">No risks identified yet</p>
          <p className="text-sm text-muted-foreground">
            Risks are generated from documents and citizen feedback through the risk engine.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {allRisks.slice(0, 6).map((risk) => (
            <RiskCard
              key={risk._id}
              risk={risk}
              onClick={() => router.push(`/risk/${risk._id}`)}
            />
          ))}
          {allRisks.length > 6 && (
            <div className="md:col-span-2 lg:col-span-3">
              <Card>
                <CardHeader>
                  <CardTitle>More Risks</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">
                    {allRisks.length - 6} more risks identified
                  </p>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      )}
    </div>
  );
}