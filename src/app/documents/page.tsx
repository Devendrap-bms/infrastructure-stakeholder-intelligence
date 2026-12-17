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
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

function formatDate(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleDateString();
}

function formatFileSize(bytes: number | undefined): string {
  if (!bytes) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function DocumentCard({ document, onClick }: { document: any; onClick: () => void }) {
  const getStatusStyle = (status: string) => {
    switch (status) {
      case "completed": return "bg-chart-2/20 text-chart-2";
      case "failed": return "bg-destructive/20 text-destructive";
      case "processing": return "bg-chart-1/20 text-chart-1";
      default: return "bg-chart-3/20 text-chart-3";
    }
  };

  return (
    <Card onClick={onClick} className="cursor-pointer hover:shadow-md transition-shadow">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{document.fileName}</CardTitle>
        <CardDescription className="text-xs">
          <Badge variant="outline" className="capitalize text-xs">
            {document.documentType?.replace("_", " ") || "Unknown"}
          </Badge>
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="text-xs text-muted-foreground space-y-1">
          <div>
            <span className="font-medium">Size: </span>
            {formatFileSize(document.fileSize)}
          </div>
          <div>
            <span className="font-medium">Uploaded: </span>
            {formatDate(document.uploadedAt)}
          </div>
          <div>
            <span className="font-medium">Processing: </span>
            <Badge className={`${getStatusStyle(document.processingStatus || "pending")}`}>
              {document.processingStatus || "pending"}
            </Badge>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ProjectDocuments({ project, router }: { project: any; router: any }) {
  const documents = useQuery(api.documents.listProjectDocuments, { projectId: project._id });

  if (!documents && project._id) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{project.name}</CardTitle>
          <CardDescription>Loading documents...</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const docArray = Array.isArray(documents) ? documents : [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{project.name}</CardTitle>
        <CardDescription>
          {docArray.length} document{docArray.length !== 1 ? "s" : ""}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {docArray.length === 0 ? (
          <p className="text-sm text-muted-foreground">No documents uploaded.</p>
        ) : (
          <div className="grid gap-2">
            {docArray.slice(0, 5).map((doc: any) => (
              <div
                key={doc._id}
                className="flex items-center justify-between p-2 rounded-md hover:bg-muted cursor-pointer"
                onClick={() => router.push(`/documents/${doc._id}`)}
              >
                <div>
                  <p className="font-medium text-sm">{doc.fileName}</p>
                  <p className="text-xs text-muted-foreground">
                    {doc.documentType?.replace("_", " ") || "Unknown"} • {formatFileSize(doc.fileSize)}
                  </p>
                </div>
                <ExternalLink className="h-4 w-4 text-muted-foreground" />
              </div>
            ))}
            {docArray.length > 5 && (
              <p className="text-xs text-muted-foreground">+ {docArray.length - 5} more</p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function DocumentsPage() {
  const router = useRouter();

  // Get user's projects
  const projects = useQuery(api.projects.listProjects);

  if (!projects) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Documents</h1>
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
        <h1 className="text-2xl font-bold">Documents</h1>
        <Button onClick={() => router.push("/projects/new")}>
          <Plus className="mr-2 h-4 w-4" />
          New Project
        </Button>
      </div>

      {projectList.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-muted-foreground mb-4">No projects found.</p>
          <Button onClick={() => router.push("/projects/new")}>
            <Plus className="mr-2 h-4 w-4" />
            Create Project
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {projectList.map((project: any) => (
            <ProjectDocuments key={project._id} project={project} router={router} />
          ))}
        </div>
      )}
    </div>
  );
}