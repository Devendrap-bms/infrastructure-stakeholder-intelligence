"use client";

import { useConvex, useMutation, useQuery } from "convex/react";
import { Download, FileText, RefreshCw, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/app/field";
import { LabeledSelect } from "@/components/app/labeled-select";
import { EmptyState, ListSkeleton } from "@/components/app/page-states";
import { ProgressBar } from "@/components/motion/progress-bar";
import { ProcessingBadge } from "@/components/official/badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/lib/convex-client";
import { formatDate } from "@/lib/domain";
import type { ProjectDocument } from "@/lib/official-types";
import type { Id } from "../../../convex/_generated/dataModel";

const MAX_BYTES = 50 * 1024 * 1024;
const EXTENSIONS = [".pdf", ".docx", ".txt"];

export const DOCUMENT_TYPES = [
  { value: "DPR", label: "DPR (Detailed Project Report)" },
  { value: "EIA", label: "EIA (Environmental Impact Assessment)" },
  { value: "ESIA", label: "ESIA (Environmental and Social Impact Assessment)" },
  { value: "EMP", label: "EMP (Environment Management Plan)" },
  { value: "SIA", label: "SIA (Social Impact Assessment)" },
  { value: "feasibility_report", label: "Feasibility report" },
  { value: "public_hearing_record", label: "Public hearing record" },
  { value: "project_proposal", label: "Project proposal" },
  { value: "technical_design", label: "Technical design" },
  { value: "engineering_drawings", label: "Engineering drawings" },
  { value: "structural_design", label: "Structural design" },
  { value: "boq", label: "Bill of quantities" },
  {
    value: "construction_specifications",
    label: "Construction specifications",
  },
  { value: "tender_notice", label: "Tender notice" },
  { value: "work_order", label: "Work order" },
  { value: "contract_agreement", label: "Contract agreement" },
  { value: "monthly_progress_report", label: "Monthly progress report" },
  { value: "inspection_report", label: "Inspection report" },
  { value: "audit_report", label: "Audit report" },
  { value: "completion_report", label: "Completion report" },
  { value: "land_acquisition", label: "Land acquisition records" },
  { value: "noc", label: "No objection certificate" },
  { value: "geographical_map", label: "Geographical map" },
  { value: "site_photograph", label: "Site photograph" },
  { value: "supporting_report", label: "Supporting report" },
];

const VISIBILITY = [
  { value: "internal", label: "Internal: officials only" },
  { value: "public", label: "Public: citizens can download" },
];

const PROVENANCE = [
  { value: "official_submission", label: "Official submission" },
  { value: "site_survey", label: "Site survey" },
  { value: "public_record", label: "Public record" },
  { value: "contract_document", label: "Contract document" },
];

function typeLabel(value: string) {
  return DOCUMENT_TYPES.find((t) => t.value === value)?.label ?? value;
}

// XMLHttpRequest, because fetch cannot report upload progress
function uploadWithProgress(
  url: string,
  file: File,
  onProgress: (ratio: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = (e) =>
      e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onerror = () => reject(new Error("The upload was interrupted."));
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300)
        return reject(new Error("The upload failed."));
      // Convex answers with JSON ({ storageId }); some setups expose it as a header instead
      let id: string | null | undefined = xhr.getResponseHeader(
        "x-convex-storage-id",
      );
      try {
        id =
          (JSON.parse(xhr.responseText) as { storageId?: string }).storageId ??
          id;
      } catch {
        // Not JSON: rely on the header
      }
      id
        ? resolve(id)
        : reject(new Error("The upload did not return a file id."));
    };
    xhr.send(file);
  });
}

function UploadDialog({
  projectId,
  open,
  onOpenChange,
}: {
  projectId: Id<"projects">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);
  const storeDocument = useMutation(api.documents.storeDocument);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState("DPR");
  const [visibility, setVisibility] = useState("internal");
  const [provenance, setProvenance] = useState("official_submission");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);

  function choose(next: File | null) {
    setError(null);
    if (!next) return setFile(null);
    const ext = `.${next.name.split(".").pop()?.toLowerCase()}`;
    if (!EXTENSIONS.includes(ext))
      return setError("Only PDF, DOCX and TXT files can be uploaded.");
    if (next.size > MAX_BYTES) return setError("Files can be at most 50 MB.");
    setFile(next);
  }

  async function submit() {
    if (!file || progress !== null) return;
    setError(null);
    setProgress(0);
    try {
      const target = await generateUploadUrl({
        projectId,
        fileName: file.name,
        documentType: type as never,
        mimeType: file.type,
      });
      const storageId = await uploadWithProgress(
        target.uploadUrl,
        file,
        setProgress,
      );
      await storeDocument({
        projectId,
        storageId,
        fileName: file.name,
        documentType: type as never,
        provenance,
        visibility: visibility as "public" | "internal",
        metadata: { title: file.name },
      });
      toast.success("Document uploaded. It is being processed.");
      setFile(null);
      setProgress(null);
      onOpenChange(false);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message.replace(/^.*Uncaught Error:\s*/, "")
          : "The upload failed.",
      );
      setProgress(null);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => progress === null && onOpenChange(o)}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload a document</DialogTitle>
          <DialogDescription>
            PDF, DOCX or TXT, up to 50 MB. Uploaded documents are reviewed
            before they are used as evidence.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field id="file" label="File" error={error ?? undefined} required>
            <input
              ref={input}
              id="file"
              type="file"
              accept={EXTENSIONS.join(",")}
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
              className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-muted file:px-3 file:py-1.5 file:text-sm"
            />
          </Field>
          <Field id="doctype" label="Document type">
            <LabeledSelect
              value={type}
              onValueChange={setType}
              options={DOCUMENT_TYPES}
            />
          </Field>
          <Field
            id="visibility"
            label="Who can see it"
            hint="Documents stay internal unless you make them public."
          >
            <LabeledSelect
              value={visibility}
              onValueChange={setVisibility}
              options={VISIBILITY}
            />
          </Field>
          <Field id="provenance" label="Source">
            <LabeledSelect
              value={provenance}
              onValueChange={setProvenance}
              options={PROVENANCE}
            />
          </Field>
          {progress !== null ? (
            <ProgressBar value={progress} label="Upload progress" />
          ) : null}
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={progress !== null}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button disabled={!file || progress !== null} onClick={submit}>
            {progress !== null
              ? `Uploading ${Math.round(progress * 100)}%`
              : "Upload"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ProjectDocuments({
  projectId,
  canEdit,
}: {
  projectId: Id<"projects">;
  canEdit: boolean;
}) {
  const convex = useConvex();
  const docs = useQuery(api.documents.listProjectDocuments, { projectId }) as
    | ProjectDocument[]
    | undefined;
  const setVisibility = useMutation(api.documents.setDocumentVisibility);
  const retry = useMutation(api.documents.retryDocumentProcessing);
  const remove = useMutation(api.documents.deleteDocument);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [toDelete, setToDelete] = useState<ProjectDocument | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(id: string, action: () => Promise<unknown>, done: string) {
    setBusy(id);
    try {
      await action();
      toast.success(done);
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message.replace(/^.*Uncaught Error:\s*/, "")
          : "That did not work.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function download(doc: ProjectDocument) {
    setBusy(doc._id);
    try {
      const res = await convex.query(api.documents.getDownloadUrl, {
        documentId: doc._id,
      });
      window.open(res.downloadUrl, "_blank", "noopener");
    } catch {
      toast.error("This document could not be opened.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Documents are internal until you make them public. Public documents
          are shown to citizens only while the project is published.
        </p>
        {canEdit ? (
          <Button onClick={() => setUploadOpen(true)}>
            <Upload aria-hidden /> Upload document
          </Button>
        ) : null}
      </div>

      {docs === undefined ? (
        <ListSkeleton rows={2} />
      ) : docs.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No documents yet"
          description={
            canEdit
              ? "Upload the DPR, assessments and approvals for this project."
              : "Nothing has been uploaded."
          }
        />
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-card">
          {docs.map((doc) => (
            <li key={doc._id} className="flex flex-col gap-2 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{doc.fileName}</p>
                  <p className="text-xs text-muted-foreground">
                    {typeLabel(doc.documentType)} · v{doc.version} ·{" "}
                    {(doc.fileSize / 1024).toFixed(0)} KB ·{" "}
                    {formatDate(doc.uploadedAt)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ProcessingBadge status={doc.processingStatus} />
                  <Badge
                    variant={
                      doc.visibility === "public" ? "default" : "outline"
                    }
                  >
                    {doc.visibility === "public" ? "Public" : "Internal"}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy === doc._id}
                  onClick={() => download(doc)}
                >
                  <Download aria-hidden /> Download
                </Button>
                {canEdit ? (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy === doc._id}
                      onClick={() =>
                        run(
                          doc._id,
                          () =>
                            setVisibility({
                              documentId: doc._id,
                              visibility:
                                doc.visibility === "public"
                                  ? "internal"
                                  : "public",
                            }),
                          doc.visibility === "public"
                            ? "Document is now internal."
                            : "Document is now public.",
                        )
                      }
                    >
                      Make {doc.visibility === "public" ? "internal" : "public"}
                    </Button>
                    {doc.processingStatus === "failed" ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy === doc._id}
                        onClick={() =>
                          run(
                            doc._id,
                            () => retry({ documentId: doc._id }),
                            "Processing restarted.",
                          )
                        }
                      >
                        <RefreshCw aria-hidden /> Retry processing
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => setToDelete(doc)}
                    >
                      <Trash2 aria-hidden /> Remove
                    </Button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <UploadDialog
        projectId={projectId}
        open={uploadOpen}
        onOpenChange={setUploadOpen}
      />

      <Dialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove this document?</DialogTitle>
            <DialogDescription>
              {toDelete?.fileName} will be deleted from the project. Evidence
              that was already created from it is not deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setToDelete(null)}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const doc = toDelete;
                setToDelete(null);
                if (doc)
                  void run(
                    doc._id,
                    () => remove({ documentId: doc._id }),
                    "Document removed.",
                  );
              }}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}