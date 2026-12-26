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
  BookOpen,
  Search,
  History,
  Shield,
} from "lucide-react";
import { useEffect } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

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

export default function HistoricalPage() {
  const router = useRouter();

  // Get current user role
  const currentUser = useQuery(api.auth.getUserWithRole, {});
  const role = currentUser?.role as string | undefined;
  const isCitizen = role === "citizen";

  // Redirect citizens (backend blocks them anyway, but show nice message)
  useEffect(() => {
    if (isCitizen) {
      router.push("/dashboard");
    }
  }, [isCitizen, router]);

  // Show loading for citizens while redirecting (or for other roles while loading)
  if (!currentUser || isCitizen) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Historical Evidence</h1>
        </div>
        <Card>
          <CardContent className="p-6 text-center">
            <Shield className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground mb-2">Historical evidence is restricted to authenticated users</p>
            <Button variant="outline" onClick={() => router.push("/dashboard")}>
              Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Get all historical evidence
  const historicalEvidence = useQuery(api.historicalEvidence.getHistoricalEvidence, { limit: 50 });

  if (!historicalEvidence) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Historical Evidence</h1>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      </div>
    );
  }

  const evidenceList = Array.isArray(historicalEvidence) ? historicalEvidence : [];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Historical Evidence</h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => router.push("/dashboard")}>
            Dashboard
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard
          title="Total Records"
          value={evidenceList.length}
          icon={<BookOpen className="h-4 w-4" />}
        />
        <StatCard
          title="Categories"
          value={[...new Set(evidenceList.flatMap((e: any) => e.relatedCategories || []))].length}
          icon={<Search className="h-4 w-4" />}
        />
        <StatCard
          title="Infrastructure Types"
          value={[...new Set(evidenceList.flatMap((e: any) => e.infrastructureTypes || []))].length}
          icon={<History className="h-4 w-4" />}
        />
        <StatCard
          title="Sources"
          value={[...new Set(evidenceList.map((e: any) => e.source))].length}
          icon={<ExternalLink className="h-4 w-4" />}
        />
      </div>

      {evidenceList.length === 0 ? (
        <div className="text-center py-12">
          <BookOpen className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <p className="text-muted-foreground mb-2">No historical evidence records found</p>
          <p className="text-sm text-muted-foreground">
            Historical evidence is populated through data ingestion processes.
          </p>
        </div>
      ) : (
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Categories</TableHead>
                <TableHead>Infrastructure Types</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {evidenceList.map((evidence) => (
                <TableRow key={evidence._id}>
                  <td className="font-medium max-w-xs truncate">{evidence.title}</td>
                  <td>{evidence.source}</td>
                  <td>
                    {evidence.relatedCategories?.map((cat: string) => (
                      <Badge key={cat} variant="outline" className="text-xs mr-1">
                        {cat}
                      </Badge>
                    ))}
                  </td>
                  <td>
                    {evidence.infrastructureTypes?.map((type: string) => (
                      <Badge key={type} variant="outline" className="text-xs mr-1">
                        {type}
                      </Badge>
                    ))}
                  </td>
                  <td>{evidence.date || formatDate(evidence.fetchedAt)}</td>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}