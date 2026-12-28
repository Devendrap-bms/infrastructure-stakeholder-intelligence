"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/lib/convex-client";
import { useParams, useRouter } from "next/navigation";
import {
  FolderKanban,
  FileText,
  MessageSquare,
  AlertTriangle,
  Users,
  Calendar,
  Briefcase,
  Upload,
  ExternalLink,
  RefreshCw,
  File as FileIcon,
  CheckCircle,
  XCircle,
} from "lucide-react";
import { cn } from "cn";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent,SelectItem,SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatDistanceToNow } from "date-fns";
import { useState } from "react";

const DOCUMENT_TYPES = [
  { value: "DPR", label: "DPR (Detailed Project Report)" },
  { value: "EIA", label: "EIA (Environmental Impact Assessment)" },
  { value: "ESIA", label: "ESIA (Environmental and Social Impact Assessment)" },
  { value: "EMP", label: "EMP (Environment Management Plan)" },
  { value: "SIA", label: "SIA (Social Impact Assessment)" },
  { value: "feasibility_report", label: "Feasibility Report" },
  { value: "public_hearing_record", label: "Public Hearing Record" },
  { value: "project_proposal", label: "Project Proposal" },
  { value: "technical_design", label: "Technical Design" },
  { value: "engineering_drawings", label: "Engineering Drawings" },
  { value: "structural_design", label: "Structural Design" },
  { value: "boq", label: "BOQ (Bill of Quantities)" },
  { value: "construction_specifications", label: "Construction Specifications" },
  { value: "tender_notice", label: "Tender Notice" },
  { value: "work_order", label: "Work Order" },
  { value: "contract_agreement", label: "Contract Agreement" },
  { value: "monthly_progress_report", label: "Monthly Progress Report" },
  { value: "inspection_report", label: "Inspection Report" },
  { value: "audit_report", label: "Audit Report" },
  { value: "completion_report", label: "Completion Report" },
  { value: "land_acquisition", label: "Land Acquisition Records" },
  { value: "noc", label: "NOC (No Objection Certificate)" },
  { value: "geographical_map", label: "Geographical Map" },
  { value: "site_photograph", label: "Site Photograph" },
  { value: "supporting_report", label: "Supporting Report" },
];

function formatDate(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleDateString();
}

function formatDateTime(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleString();
}

function formatFileSize(bytes: number | undefined): string {
  if (!bytes) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ProjectHeader({ project }: { project: any }) {
  const statusStyles: Record<string, string> = {
    planning: "bg-chart-1/20 text-chart-1",
    active: "bg-chart-2/20 text-chart-2",
    completed: "bg-secondary/20 text-secondary",
    cancelled: "bg-destructive/20 text-destructive",
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{project.name}</h1>
          <p className="text-muted-foreground max-w-2xl">
            {project.description || "No description available"}
          </p>
        </div>
        <Badge className={cn(statusStyles[project.status || "planning"], "capitalize")}>
          {project.status || "planning"}
        </Badge>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
        <div className="flex items-center gap-2">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L11.657 10.657a2 2 0 00-2.828 0l-1.343 1.343a2 2 0 000 2.828l2.343 2.343a2 2 0 002.828 0l6.364-6.364z" /></svg>
          <span>{project.location?.address || `${project.location?.lat}, ${project.location?.lng}`}</span>
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <span>
            Created: {formatDate(project.createdAt)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <span>
            Updated: {formatDate(project.updatedAt)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Briefcase className="h-4 w-4 text-muted-foreground" />
          <span>Owner: {project.ownerId?.slice(0, 8)}...</span>
        </div>
      </div>
    </div>
  );
}

function ProjectStats({ project, documents, feedback }: { project: any; documents: any[]; feedback: any[] }) {
  const verifiedCount = documents?.filter((d: any) => d.verificationStatus === "verified").length || 0;
  const processingCount = documents?.filter((d: any) => d.processingStatus === "processing").length || 0;
  const failedCount = documents?.filter((d: any) => d.processingStatus === "failed").length || 0;

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-6">
      <StatCard
        title="Documents"
        value={documents?.length || 0}
        icon={<FileText className="h-6 w-6 text-chart-1" />}
      />
      <StatCard
        title="Verified"
        value={verifiedCount}
        icon={<CheckCircle className="h-6 w-6 text-chart-2" />}
      />
      <StatCard
        title="Processing"
        value={processingCount}
        icon={<RefreshCw className="h-6 w-6 text-chart-3" />}
      />
      <StatCard
        title="Failed"
        value={failedCount}
        icon={<XCircle className="h-6 w-6 text-destructive" />}
      />
      <StatCard
        title="Feedback"
        value={feedback?.length || 0}
        icon={<MessageSquare className="h-6 w-6 text-chart-4" />}
      />
      <StatCard
        title="Members"
        value={project._memberCount || 1}
        icon={<Users className="h-6 w-6 text-chart-5" />}
      />
    </div>
  );
}

interface StatCardProps {
  title: string;
  value: number;
  icon: React.ReactNode;
}

function StatCard({ title, value, icon }: StatCardProps) {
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

function UploadDocumentDialog({ projectId, open, onOpenChange }: { projectId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState("");
  const [documentType, setDocumentType] = useState("");
  const [provenance, setProvenance] = useState("");
  const [pages, setPages] = useState("");
  const [author, setAuthor] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);
  const storeDocument = useMutation(api.documents.storeDocument);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      setFile(selectedFile);
      setFileName(selectedFile.name);
      if (!documentType) {
        const ext = selectedFile.name.split('.').pop()?.toUpperCase();
        const typeMap: Record<string, string> = {
          'PDF': 'DPR',
          'DOC': 'DPR',
          'DOCX': 'DPR',
          'TXT': 'supporting_report',
        };
        setDocumentType(typeMap[ext || ''] || 'DPR');
      }
    }
  };

  const handleUpload = async () => {
    if (!file || !documentType) {
      return;
    }

    try {
      const uploadUrl = await generateUploadUrl({
        projectId: projectId as any,
        fileName: fileName,
        documentType: documentType as any,
        mimeType: file.type,
      });

      const response = await fetch(uploadUrl.uploadUrl, {
        method: "POST",
        body: file,
        headers: {
          "Content-Type": file.type,
        },
      });

      if (!response.ok) {
        throw new Error("Upload failed");
      }

      const storageId = response.headers.get("x-convex-storage-id");
      if (!storageId) {
        throw new Error("Failed to get storage ID");
      }

      await storeDocument({
        projectId: projectId as any,
        storageId: storageId,
        fileName: fileName,
        documentType: documentType as any,
        provenance: provenance || "site_survey",
        metadata: {
          pages: pages ? parseInt(pages) : undefined,
          author: author || undefined,
          title: title || undefined,
          description: description || undefined,
        },
      });

      setFile(null);
      setFileName("");
      setDocumentType("");
      setProvenance("");
      setPages("");
      setAuthor("");
      setTitle("");
      setDescription("");
      onOpenChange(false);
    } catch (error) {
      console.error("Upload error:", error);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Upload Document</DialogTitle>
          <DialogDescription>
            Upload a document to this project. Files are validated for type and size (max 50MB).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="file">File</Label>
            <Input
              id="file"
              type="file"
              accept=".pdf,.doc,.docx,.txt"
              onChange={handleFileChange}
            />
            {fileName && (
              <p className="text-sm text-muted-foreground mt-1">{fileName}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label>Document Type</Label>
            <Select value={documentType} onValueChange={setDocumentType}>
              <SelectTrigger>
                <SelectValue placeholder="Select document type" />
              </SelectTrigger>
              <SelectContent>
                {DOCUMENT_TYPES.map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    {type.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Provenance</Label>
            <Select value={provenance} onValueChange={setProvenance}>
              <SelectTrigger>
                <SelectValue placeholder="Select provenance" />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PROVENANCE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Document Details</Label>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="title">Title</Label>
                <Input
                  id="title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Document title"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="author">Author</Label>
                <Input
                  id="author"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Author"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Document description"
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pages">Number of Pages</Label>
              <Input
                id="pages"
                type="number"
                value={pages}
                onChange={(e) => setPages(e.target.value)}
                placeholder="e.g., 25"
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleUpload} disabled={!file || !documentType}>
            Upload
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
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

function DocumentsTab({ documents, projectId }: { documents: any[]; projectId: string }) {
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [retryDocumentId, setRetryDocumentId] = useState<string | null>(null);
  const retryDocument = useMutation(api.documents.retryDocumentProcessing);

  const handleRetry = async (documentId: string) => {
    try {
      await retryDocument({ documentId: documentId as any });
    } catch (error) {
      console.error("Retry failed:", error);
    }
  };

  if (!documents || documents.length === 0) {
    return (
      <div className="space-y-4">
        <Button onClick={() => setUploadDialogOpen(true)}>
          <Upload className="mr-2 h-4 w-4" />
          Upload Document
        </Button>

        <UploadDocumentDialog
          projectId={projectId}
          open={uploadDialogOpen}
          onOpenChange={setUploadDialogOpen}
        />

        <div className="text-center py-12">
          <p className="text-muted-foreground">No documents uploaded yet.</p>
          <p className="text-sm text-muted-foreground mt-2">
            Upload document files to associate with this project.
          </p>
        </div>
      </div>
    );
  }

  const failedDocs = documents.filter((d) => d.processingStatus === "failed");
  const processingDocs = documents.filter((d) => d.processingStatus === "processing");

  return (
    <div className="space-y-4">
      <UploadDocumentDialog
        projectId={projectId}
        open={uploadDialogOpen}
        onOpenChange={setUploadDialogOpen}
      />

      <div className="rounded-md border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Processing</TableHead>
              <TableHead>Verification</TableHead>
              <TableHead>Size</TableHead>
              <TableHead>Uploaded</TableHead>
              <TableHead>Provenance</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {documents.map((doc) => (
              <TableRow key={doc._id}>
                <td className="font-medium">
                  {doc.fileName}
                  {doc.metadata?.title && doc.metadata.title !== doc.fileName && (
                    <div className="text-xs text-muted-foreground">
                      "{doc.metadata.title}"
                    </div>
                  )}
                </td>
                <td>
                  <Badge variant="outline" className="capitalize">
                    {doc.documentType?.replace("_", " ") || "Unknown"}
                  </Badge>
                </td>
                <td>
                  <ProcessingStatusBadge
                    status={doc.processingStatus || "pending"}
                    attempt={doc.processingAttempt}
                  />
                  {doc.processingStatus === "failed" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRetry(doc._id)}
                      className="ml-2 text-red-600"
                    >
                      <RefreshCw className="h-3 w-3" />
                    </Button>
                  )}
                </td>
                <td>
                  {doc.verificationStatus === "verified" ? (
                    <Badge className="bg-chart-2/20 text-chart-2 flex items-center gap-1">
                      <CheckCircle className="h-3 w-3" />
                      Verified
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-muted text-muted-foreground">
                      {doc.verificationStatus === "unverified" ? "Unverified" : "Pending"}
                    </Badge>
                  )}
                </td>
                <td>{formatFileSize(doc.fileSize)}</td>
                <td className="text-xs text-muted-foreground">
                  {formatDateTime(doc.uploadedAt)}
                </td>
                <td className="text-sm">
                  <Badge variant="secondary" className="text-xs">
                    {PROVENANCE_LABELS[doc.provenance] || doc.provenance || "Unknown"}
                  </Badge>
                  {doc.metadata?.description && (
                    <div className="text-xs text-muted-foreground mt-1 max-w-xs truncate">
                      {doc.metadata.description}
                    </div>
                  )}
                </td>
                <td>
                  <Button variant="ghost" size="sm">
                    <ExternalLink className="h-4 w-4" />
                  </Button>
                </td>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {failedDocs.length > 0 && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-4">
          <h4 className="font-medium text-destructive mb-2">Failed Processing</h4>
          <p className="text-sm text-muted-foreground">
            The following documents failed processing and may need attention:
          </p>
          <ul className="text-sm text-muted-foreground mt-2">
            {failedDocs.map((doc) => (
              <li key={doc._id}>{doc.fileName}</li>
            ))}
          </ul>
        </div>
      )}

      {processingDocs.length > 0 && (
        <div className="bg-chart-1/10 border border-chart-1/30 rounded-lg p-4">
          <h4 className="font-medium text-chart-1 mb-2">Processing</h4>
          <p className="text-sm text-muted-foreground">
            {processingDocs.length} document(s) are currently being processed:
          </p>
        </div>
      )}
    </div>
  );
}

function FeedbackTab({ feedback }: { feedback: any[] }) {
  if (!feedback || feedback.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">No feedback received yet.</p>
      </div>
    );
  }

  const feedbackWithStatus = feedback.slice(0, 10);

  return (
    <div className="space-y-4">
      <div className="rounded-md border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              <TableHead>Confidence</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Submitted</TableHead>
              <TableHead>Preview</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {feedbackWithStatus.map((fb) => (
              <TableRow key={fb._id}>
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
                  {formatDate(fb.submittedAt) || "-"}
                </td>
                <td className="max-w-xs truncate">
                  {fb.content?.slice(0, 50)}...
                </td>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {feedback.length > 10 && (
        <p className="text-sm text-muted-foreground">
          Showing 10 of {feedback.length} feedback items
        </p>
      )}
    </div>
  );
}

function ConcernsTab({ concerns }: { concerns: any[] }) {
  if (!concerns || concerns.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">No concerns identified yet.</p>
        <p className="text-sm text-muted-foreground mt-2">
          Concerns are identified from citizen feedback analysis.
        </p>
      </div>
    );
  }

  const priorityStyles: Record<string, string> = {
    high: "bg-destructive/20 text-destructive",
    medium: "bg-chart-3/20 text-chart-3",
    low: "bg-chart-2/20 text-chart-2",
  };

  return (
    <div className="space-y-4">
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Title</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Frequency</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Confidence</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {concerns.map((concern) => (
              <TableRow key={concern.concernId}>
                <td className="font-medium">{concern.title}</td>
                <td>
                  <Badge variant="outline" className="capitalize">
                    {concern.category || "unclassified"}
                  </Badge>
                </td>
                <td>{concern.frequency}</td>
                <td>
                  <Badge className={priorityStyles[concern.priorityLevel || "medium"]}>
                    {concern.priorityLevel || "medium"}
                  </Badge>
                </td>
                <td>{concern.confidenceAvg ? `${Math.round(concern.confidenceAvg * 100)}%` : "-"}</td>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export default function ProjectDetailPage() {
  const params = useParams() as { id: string };
  const router = useRouter();

  // Cast to 'any' to work around Convex Id type constraints - the runtime will handle the coercion
  const projectId = params.id as any;

  const project = useQuery(api.projects.getProject, { projectId });
  const documents = useQuery(
    api.documents.listProjectDocuments,
    project ? { projectId } : "skip",
  );
  const feedback = useQuery(
    api.citizen_feedback.listProjectFeedback,
    project ? { projectId: projectId as any, limit: 50 } : "skip",
  );
  const concerns = useQuery(
    api.citizen_feedback.getGroupedConcerns,
    project ? { projectId, limit: 20 } : "skip",
  );

  if (project === undefined) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (project === null) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <p className="text-lg font-medium">
            You don&apos;t have permission to access this project
          </p>
          <p className="text-sm text-muted-foreground">
            This project may not exist, or you are not authorized to view it.
          </p>
          <Button variant="outline" onClick={() => router.back()}>
            Go back
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <ProjectHeader project={project} />

      <ProjectStats project={project} documents={documents || []} feedback={feedback || []} />

      <Tabs defaultValue="documents" className="space-y-4">
        <TabsList>
          <TabsTrigger value="documents">
            Documents ({documents?.length || 0})
          </TabsTrigger>
          <TabsTrigger value="feedback">
            Feedback ({feedback?.length || 0})
          </TabsTrigger>
          <TabsTrigger value="concerns">
            Concerns ({(concerns as any)?.recurringConcerns?.length || 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="documents">
          <DocumentsTab documents={documents || []} projectId={projectId} />
        </TabsContent>

        <TabsContent value="feedback">
          <FeedbackTab feedback={feedback || []} />
        </TabsContent>

        <TabsContent value="concerns">
          <ConcernsTab concerns={(concerns as any)?.concerns || []} />
        </TabsContent>
      </Tabs>
    </div>
  );
}