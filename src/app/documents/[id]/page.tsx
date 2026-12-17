"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/lib/convex-client";
import { useParams, useRouter } from "next/navigation";
import {
  ExternalLink,
  FileText,
  Download,
  ShieldCheck,
  CheckCircle,
  XCircle,
  RefreshCw,
  ChevronLeft,
  Copy,
  AlertTriangle,
} from "lucide-react";
import { cn } from "cn";
import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

const PROVENANCE_LABELS: Record<string, string> = {
  "site_survey": "Site Survey",
  "community_consultation": "Community Consultation",
  "government_source": "Government Source",
  "third_party": "Third Party",
  "internal_review": "Internal Review",
  "field_verification": "Field Verification",
  "public_record": "Public Record",
  "contract_document": "Contract Document",
};

function formatFileSize(bytes: number | undefined): string {
  if (!bytes) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleString();
}

function ProcessingStatusBadge({ status, attempt }: { status: string; attempt?: number }) {
  const statusConfig: Record<string, { color: string; label: string; icon: React.ReactNode }> = {
    pending: { color: "bg-chart-3/20 text-chart-3", label: "Pending", icon: <AlertTriangle className="h-3 w-3" /> },
    processing: { color: "bg-chart-1/20 text-chart-1", label: "Processing", icon: <RefreshCw className="h-3 w-3 animate-spin" /> },
    completed: { color: "bg-chart-2/20 text-chart-2", label: "Completed", icon: <CheckCircle className="h-3 w-3" /> },
    failed: { color: "bg-destructive/20 text-destructive", label: "Failed", icon: <XCircle className="h-3 w-3" /> },
  };

  const config = statusConfig[status] || statusConfig["pending"];

  return (
    <Badge className={`${config.color} flex items-center gap-1`}>
      {config.icon}
      {config.label}
      {attempt !== undefined && status === "processing" && (
        <span className="text-xs opacity-75"> (Attempt {attempt})</span>
      )}
    </Badge>
  );
}

function AlertTriangleIcon() {
  return <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.73 6.972c-.77-1.616-2.694-1.616-3.464 0L3.34 16.972c-.77 1.616.732 3 1.732 3z" /></svg>;
}

export default function DocumentDetailPage() {
  const params = useParams() as { id: string };
  const router = useRouter();

  const documentId = params.id as any;

  const document = useQuery(api.documents.getDocument, { documentId });
  const extractedText = useQuery(api.documents.getDocumentExtractedText, { documentId });
  const project = document ? useQuery(api.projects.getProject, { projectId: document.projectId }) : undefined;
  const downloadData = useQuery(api.documents.getDownloadUrl, { documentId });
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      if (downloadData?.downloadUrl) {
        window.open(downloadData.downloadUrl, "_blank");
      }
    } catch (e) {
      alert("Download failed: " + (e as Error).message);
    } finally {
      setDownloading(false);
    }
  };

  if (!document) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" onClick={() => router.back()}>
          <ChevronLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const statusStyles: Record<string, string> = {
    completed: "bg-chart-2/20 text-chart-2",
    failed: "bg-destructive/20 text-destructive",
    pending: "bg-chart-3/20 text-chart-3",
    processing: "bg-chart-1/20 text-chart-1",
  };

  return (
    <div className="space-y-6">
      <Button variant="ghost" onClick={() => router.back()}>
        <ChevronLeft className="mr-2 h-4 w-4" />
        Back
      </Button>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle>{document.fileName}</CardTitle>
            <CardDescription>
              <Badge variant="outline" className="capitalize mb-2">
                {document.documentType?.replace("_", " ") || "Unknown"}
              </Badge>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div>
                <h4 className="font-medium mb-2">Document Metadata</h4>
                <div className="grid gap-2 text-sm">
                  {document.metadata?.title && (
                    <div>
                      <span className="text-muted-foreground">Title: </span>
                      {document.metadata.title}
                    </div>
                  )}
                  {document.metadata?.author && (
                    <div>
                      <span className="text-muted-foreground">Author: </span>
                      {document.metadata.author}
                    </div>
                  )}
                  {document.metadata?.description && (
                    <div>
                      <span className="text-muted-foreground">Description: </span>
                      {document.metadata.description}
                    </div>
                  )}
                  {document.metadata?.pages && (
                    <div>
                      <span className="text-muted-foreground">Pages: </span>
                      {document.metadata.pages}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <h4 className="font-medium mb-2">Processing Details</h4>
                <div className="grid gap-2 text-sm">
                  <div>
                    <span className="text-muted-foreground">Upload Status: </span>
                    <Badge className={statusStyles[document.uploadStatus || "pending"]}>
                      {document.uploadStatus || "pending"}
                    </Badge>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Processing Status: </span>
                    <ProcessingStatusBadge
                      status={document.processingStatus || "pending"}
                      attempt={document.processingAttempt}
                    />
                  </div>
                  <div>
                    <span className="text-muted-foreground">Entity Extraction: </span>
                    <Badge className={statusStyles[document.entityExtractionStatus || "pending"]}>
                      {document.entityExtractionStatus || "pending"}
                    </Badge>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Verification Status: </span>
                    {document.verificationStatus === "verified" ? (
                      <Badge className="bg-chart-2/20 text-chart-2">
                        <ShieldCheck className="h-3 w-3 mr-1" />
                        Verified
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="bg-muted text-muted-foreground">
                        {document.verificationStatus === "unverified" ? "Unverified" : "Pending"}
                      </Badge>
                    )}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Provenance: </span>
                    {PROVENANCE_LABELS[document.provenance] || document.provenance}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="font-medium mb-2">File Details</h4>
                <div className="grid gap-2 text-sm">
                  <div>
                    <span className="text-muted-foreground">File Size: </span>
                    {formatFileSize(document.fileSize)}
                  </div>
                  <div>
                    <span className="text-muted-foreground">MIME Type: </span>
                    {document.mimeType}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Uploaded: </span>
                    {formatDate(document.uploadedAt)}
                  </div>
                  <div>
                    <span className="text-muted-foreground">By: </span>
                    {document.uploadedBy?.slice(0, 8)}...
                  </div>
                </div>
              </div>

              <div>
                <h4 className="font-medium mb-2">Actions</h4>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handleDownload} disabled={downloading}>
                    <Download className="h-4 w-4 mr-2" />
                    {downloading ? "Downloading..." : "Download"}
                  </Button>
                  <Button variant="outline" size="sm">
                    <ExternalLink className="h-4 w-4 mr-2" />
                    View in Project
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Project</CardTitle>
          </CardHeader>
          <CardContent>
            {project ? (
              <Button variant="outline" onClick={() => router.push(`/projects/${project._id}`)}>
                {project.name}
              </Button>
            ) : (
              <p className="text-muted-foreground">Project not loaded</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="extracted">
        <TabsList>
          <TabsTrigger value="extracted">Extracted Text</TabsTrigger>
          <TabsTrigger value="chunks">Chunk Details</TabsTrigger>
        </TabsList>

        <TabsContent value="extracted">
          <Card>
            <CardHeader>
              <CardTitle>Extracted Text</CardTitle>
            </CardHeader>
            <CardContent>
              {extractedText?.totalText ? (
                <div className="bg-muted p-4 rounded-md max-h-96 overflow-y-auto">
                  <pre className="whitespace-pre-wrap text-sm font-mono">
                    {extractedText.totalText}
                  </pre>
                  <div className="mt-4 text-xs text-muted-foreground">
                    {extractedText.chunkCount} chunks extracted
                  </div>
                </div>
              ) : (
                <p className="text-muted-foreground">No text has been extracted yet.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="chunks">
          <Card>
            <CardHeader>
              <CardTitle>Chunk Details</CardTitle>
            </CardHeader>
            <CardContent>
              {extractedText?.chunkCount ? (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Total chunks: {extractedText.chunkCount}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Chunks contain extracted text from the document using PDF/DOC parsing.
                    Full text can be viewed in the Extracted Text tab.
                  </p>
                </div>
              ) : (
                <p className="text-muted-foreground">No chunk information available yet.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}