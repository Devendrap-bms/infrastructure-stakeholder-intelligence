"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/lib/convex-client";
import { useParams, useRouter } from "next/navigation";
import {
  ExternalLink,
  Download,
  ShieldCheck,
  CheckCircle,
  XCircle,
  RefreshCw,
  ChevronLeft,
  Copy,
  Flag,
  AlertTriangle,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "te", label: "Telugu (Native)" },
  { value: "te-Latn", label: "Telugu (Romanized)" },
  { value: "kn", label: "Kannada (Native)" },
  { value: "kn-Latn", label: "Kannada (Romanized)" },
];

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

export default function FeedbackDetailPage() {
  const params = useParams() as { id: string };
  const router = useRouter();

  const feedbackId = params.id as any;

  const feedback = useQuery(api.citizen_feedback.getFeedback, { feedbackId });
  const project = feedback ? useQuery(api.projects.getProject, { projectId: feedback.projectId }) : undefined;

  const updateReviewStatus = useMutation(api.citizen_feedback.updateReviewStatus);
  const [reviewNotes, setReviewNotes] = useState("");

  if (!feedback) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" onClick={() => router.back()}>
          <ChevronLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <Card>
          <CardContent className="pt-6">
            <p className="text-muted-foreground">Loading...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const handleReview = async (status: "pending" | "reviewed" | "flagged") => {
    try {
      await updateReviewStatus({
        feedbackId,
        status,
        notes: reviewNotes,
      });
    } catch (error) {
      console.error("Review update failed:", error);
    }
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
            <CardTitle>Feedback Details</CardTitle>
            <CardDescription>
              Submitted {formatDate(feedback.submittedAt)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div>
                <h4 className="font-medium mb-2">Content</h4>
                <div className="bg-muted p-4 rounded-md">
                  <p className="whitespace-pre-wrap">{feedback.content}</p>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <h4 className="font-medium mb-2">Metadata</h4>
                  <div className="space-y-2 text-sm">
                    <div>
                      <span className="text-muted-foreground">Language: </span>
                      {LANGUAGES.find(l => l.value === feedback.language)?.label || feedback.language}
                    </div>
                    <div>
                      <span className="text-muted-foreground">Source: </span>
                      {feedback.source}
                    </div>
                    <div>
                      <span className="text-muted-foreground">ID: </span>
                      <code className="text-xs">{feedback._id.slice(0, 12)}...</code>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="font-medium mb-2">Processing Status</h4>
                  <div className="space-y-2">
                    <div>
                      <span className="text-muted-foreground">Classification: </span>
                      <ProcessingStatusBadge
                        status={feedback.classificationStatus || "pending"}
                      />
                    </div>
                    <div>
                      <span className="text-muted-foreground">Human Review: </span>
                      {feedback.humanReviewStatus === "reviewed" && (
                        <Badge className="bg-chart-2/20 text-chart-2">
                          <CheckCircle className="h-3 w-3 mr-1" />
                          Reviewed
                        </Badge>
                      )}
                      {feedback.humanReviewStatus === "flagged" && (
                        <Badge className="bg-destructive/20 text-destructive">
                          <Flag className="h-3 w-3 mr-1" />
                          Flagged
                        </Badge>
                      )}
                      {feedback.humanReviewStatus === "pending" && (
                        <Badge variant="outline" className="bg-chart-3/20 text-chart-3">
                          Pending
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {feedback.category && (
                <div>
                  <h4 className="font-medium mb-2">Classification</h4>
                  <div className="space-y-2 text-sm">
                    <div>
                      <span className="text-muted-foreground">Category: </span>
                      <Badge variant="outline" className="capitalize">
                        {feedback.category}
                      </Badge>
                    </div>
                    {feedback.confidence && (
                      <div>
                        <span className="text-muted-foreground">Confidence: </span>
                        {Math.round(feedback.confidence * 100)}%
                      </div>
                    )}
                  </div>
                </div>
              )}

              {feedback.entities && (
                <div>
                  <h4 className="font-medium mb-2">Extracted Entities</h4>
                  <div className="space-y-1 text-sm">
                    {feedback.entities.locations && feedback.entities.locations.length > 0 && (
                      <div>
                        <span className="text-muted-foreground">Locations: </span>
                        {feedback.entities.locations.join(", ")}
                      </div>
                    )}
                    {feedback.entities.stakeholders && feedback.entities.stakeholders.length > 0 && (
                      <div>
                        <span className="text-muted-foreground">Stakeholders: </span>
                        {feedback.entities.stakeholders.join(", ")}
                      </div>
                    )}
                    {feedback.entities.infrastructureTypes && feedback.entities.infrastructureTypes.length > 0 && (
                      <div>
                        <span className="text-muted-foreground">Infrastructure: </span>
                        {feedback.entities.infrastructureTypes.join(", ")}
                      </div>
                    )}
                  </div>
                </div>
              )}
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

      <Card>
        <CardHeader>
          <CardTitle>Review Actions</CardTitle>
          <CardDescription>
            Update human review status for this feedback
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2">
            <Button
              variant={feedback.humanReviewStatus === "reviewed" ? "default" : "outline"}
              onClick={() => handleReview("reviewed")}
            >
              <CheckCircle className="h-4 w-4 mr-2" />
              Mark as Reviewed
            </Button>
            <Button
              variant={feedback.humanReviewStatus === "flagged" ? "default" : "outline"}
              onClick={() => handleReview("flagged")}
            >
              <Flag className="h-4 w-4 mr-2" />
              Flag for Review
            </Button>
            <Button
              variant={feedback.humanReviewStatus === "pending" ? "default" : "outline"}
              onClick={() => handleReview("pending")}
            >
              Reset to Pending
            </Button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes">Notes</Label>
            <Textarea
              id="notes"
              placeholder="Add review notes (optional)..."
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              rows={3}
            />
          </div>

          <Button
            onClick={() => handleReview(feedback.humanReviewStatus === "reviewed" ? "pending" : "reviewed")}
            disabled={!reviewNotes && feedback.humanReviewStatus === "flagged"}
          >
            Save Notes
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}