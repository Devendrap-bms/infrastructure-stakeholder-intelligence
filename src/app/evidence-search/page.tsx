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
  Search,
  FileQuestion,
  MessageSquare,
  History,
  Network,
  MapPin,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";

const ENTITY_TYPES = [
  { value: "stakeholder", label: "Stakeholder", icon: Users, color: "bg-chart-1/20 text-chart-1" },
  { value: "project", label: "Project", icon: FolderKanban, color: "bg-chart-2/20 text-chart-2" },
  { value: "document", label: "Document", icon: FileText, color: "bg-chart-4/20 text-chart-4" },
  { value: "impact", label: "Impact", icon: AlertTriangle, color: "bg-destructive/20 text-destructive" },
  { value: "concern", label: "Concern", icon: MessageSquare, color: "bg-chart-3/20 text-chart-3" },
  { value: "location", label: "Location", icon: MapPin, color: "bg-muted text-muted-foreground" },
];

function formatDate(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleDateString();
}

export default function EvidenceSearchPage() {
  const router = useRouter();

  const projects = useQuery(api.projects.listProjects);

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [evidenceType, setEvidenceType] = useState<"document" | "feedback" | "historical">("document");
  const [evidenceId, setEvidenceId] = useState<string>("");

  // Only run queries when we have a project selected
  const projectDocuments = selectedProjectId
    ? useQuery(api.documents.listProjectDocuments, { projectId: selectedProjectId as any })
    : (null as any);

  const projectFeedback = selectedProjectId
    ? useQuery(api.citizen_feedback.listProjectFeedback, { projectId: selectedProjectId as any, limit: 100 })
    : (null as any);

  const entities = (selectedProjectId && evidenceId)
    ? useQuery(api.graph.findEntitiesByEvidence, {
        projectId: selectedProjectId as any,
        ...(evidenceType === "document" && { documentId: evidenceId as any }),
        ...(evidenceType === "feedback" && { feedbackId: evidenceId as any }),
        ...(evidenceType === "historical" && { evidenceId: evidenceId as any }),
      })
    : (null as any);

  // Fallback to empty arrays when no results
  const documents = projectDocuments || [];
  const feedback = projectFeedback || [];
  const resultEntities = entities || [];

  if (!projects) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Evidence Search</h1>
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

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Evidence Search</h1>
        <Button variant="outline" onClick={() => router.push("/dashboard")}>
          Dashboard
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Search Entities by Evidence</CardTitle>
          <CardDescription>
            Find all graph entities linked to a specific document, feedback item, or historical evidence record.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <label className="text-sm font-medium">Project *</label>
              <Select value={selectedProjectId || ""} onValueChange={setSelectedProjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a project" />
                </SelectTrigger>
                <SelectContent>
                  {projectList.map((p) => (
                    <SelectItem key={p._id} value={p._id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Evidence Type *</label>
              <Select value={evidenceType} onValueChange={(v: any) => { setEvidenceType(v); setEvidenceId(""); }}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="document">Document</SelectItem>
                  <SelectItem value="feedback">Citizen Feedback</SelectItem>
                  <SelectItem value="historical">Historical Evidence</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Evidence Item *</label>
              <Select value={evidenceId} onValueChange={setEvidenceId} disabled={!selectedProjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select evidence" />
                </SelectTrigger>
                <SelectContent>
                  {evidenceType === "document" && documents.map((doc: any) => (
                    <SelectItem key={doc._id} value={doc._id}>
                      {doc.title} ({doc.documentType})
                    </SelectItem>
                  ))}
                  {evidenceType === "feedback" && feedback.map((fb: any) => (
                    <SelectItem key={fb._id} value={fb._id}>
                      {fb.content?.slice(0, 50)}... ({fb.category || "unclassified"})
                    </SelectItem>
                  ))}
                  {evidenceType === "historical" && (
                    <SelectItem value="" disabled>
                      Historical evidence requires separate query
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>

          {selectedProjectId && evidenceId && (
            <Button onClick={() => {}} disabled>
              <Search className="h-4 w-4 mr-2" />
              Search
            </Button>
          )}
        </CardContent>
      </Card>

      {selectedProjectId && evidenceId && resultEntities && (
        <div className="space-y-4">
          <h2 className="text-xl font-semibold">Linked Entities ({entities.length})</h2>

          {entities.length === 0 ? (
            <Card>
              <CardContent className="pt-6 text-center">
                <Search className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground mb-2">No linked entities found</p>
                <p className="text-sm text-muted-foreground">
                  This evidence item is not yet connected to any graph entities.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {entities.map((entity: any) => {
                const typeInfo = ENTITY_TYPES.find(t => t.value === entity.entityType) || ENTITY_TYPES[0];
                const Icon = typeInfo.icon;

                return (
                  <Card key={entity._id} className="hover:shadow-md transition-shadow">
                    <CardHeader className="pb-2">
                      <div className="flex items-center gap-2">
                        <Icon className={`h-4 w-4 ${typeInfo.color.replace("bg-", "text-").replace(" text-", "")}`} />
                        <CardTitle className="text-sm capitalize">{entity.entityType}</CardTitle>
                      </div>
                    </CardHeader>
                    <CardContent className="pt-0 space-y-2">
                      <p className="font-medium">{entity.name}</p>
                      {entity.description && (
                        <p className="text-sm text-muted-foreground line-clamp-2">{entity.description}</p>
                      )}
                      <div className="flex flex-wrap gap-1">
                        {entity.tags?.map((tag: string) => (
                          <Badge key={tag} variant="outline" className="text-xs">{tag}</Badge>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">Source: {entity.sourceDocument || "Unknown"}</p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
