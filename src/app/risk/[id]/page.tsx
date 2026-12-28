"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/lib/convex-client";
import { useRouter, useParams } from "next/navigation";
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
  ArrowLeft,
  Clock,
  UserCheck,
  UserX,
  Play,
  CheckCheck,
  AlertCircle,
  Download,
  Search,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";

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

const MITIGATION_STATUSES = [
  { value: "proposed", label: "Proposed", color: "bg-chart-3/20 text-chart-3" },
  { value: "approved", label: "Approved", color: "bg-chart-1/20 text-chart-1" },
  { value: "implemented", label: "Implemented", color: "bg-chart-4/20 text-chart-4" },
  { value: "rejected", label: "Rejected", color: "bg-destructive/20 text-destructive" },
];

const MITIGATION_EFFECTIVENESS = [
  { value: "NOT_ASSESSED", label: "Not Assessed", color: "bg-muted text-muted-foreground" },
  { value: "ASSESSED", label: "Assessed", color: "bg-chart-2/20 text-chart-2" },
];

function formatDate(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleDateString();
}

function RiskDetailPage() {
  const router = useRouter();
  const params = useParams();
  const riskId = params.id as string;

  const riskData = useQuery(api.risk.getRiskWithEvidence, { riskId: riskId as any });
const risk = riskData?.risk;
const evidenceItems = riskData?.evidence || [];
const historicalAnalogues = riskData?.historicalAnalogues || [];
  const mitigations = useQuery(api.risk.getMitigationsForRisk, { riskId: riskId as any });

  const approveMitigation = useMutation(api.risk.approveMitigation);
  const rejectMitigation = useMutation(api.risk.rejectMitigation);
  const implementMitigation = useMutation(api.risk.implementMitigation);
  const verifyMitigationEffectiveness = useMutation(api.risk.verifyMitigationEffectiveness);
  const createMitigationCandidate = useMutation(api.risk.createMitigationCandidate);

  const [showProposeDialog, setShowProposeDialog] = useState(false);
  const [proposeTemplateId, setProposeTemplateId] = useState("");
  const [proposeDescription, setProposeDescription] = useState("");
  const [proposeEvidenceType, setProposeEvidenceType] = useState("reported_concern");
  const [proposeEvidenceRef, setProposeEvidenceRef] = useState("");

  const [implementDialog, setImplementDialog] = useState<{ open: boolean; mitigationId: string }>({ open: false, mitigationId: "" });
  const [implementEvidenceRef, setImplementEvidenceRef] = useState("");
  const [implementNotes, setImplementNotes] = useState("");

  const [verifyDialog, setVerifyDialog] = useState<{ open: boolean; mitigationId: string }>({ open: false, mitigationId: "" });
  const [verifyEffectiveness, setVerifyEffectiveness] = useState(0);
  const [verifyEvidenceRef, setVerifyEvidenceRef] = useState("");
  const [verifyNotes, setVerifyNotes] = useState("");

  const [rejectDialog, setRejectDialog] = useState<{ open: boolean; mitigationId: string }>({ open: false, mitigationId: "" });
  const [rejectNotes, setRejectNotes] = useState("");

  if (!risk) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Risk Detail</h1>
          <Button variant="outline" onClick={() => router.push(`/admin/projects/${risk.projectId}`)}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      </div>
    );
  }

  const riskLevel = RISK_LEVELS.find(r => r.value === risk.riskLevel);
  const riskStatus = RISK_STATUSES.find(s => s.value === risk.status);
  const mitigationList = mitigations || [];

  const handlePropose = async () => {
    if (!proposeTemplateId || !proposeDescription) return;
    try {
      await createMitigationCandidate({
        riskId: riskId as any,
        mitigationId: proposeTemplateId as any,
        supportingEvidenceType: proposeEvidenceType as any,
        supportingEvidenceRef: proposeEvidenceRef ? proposeEvidenceRef as any : undefined,
        notes: proposeDescription,
      });
      setShowProposeDialog(false);
      setProposeTemplateId("");
      setProposeDescription("");
      setProposeEvidenceType("reported_concern");
      setProposeEvidenceRef("");
    } catch (e) {
      alert("Failed to propose mitigation: " + (e as Error).message);
    }
  };

  const handleApprove = async (mitigationId: string) => {
    try {
      await approveMitigation({ mitigationId: mitigationId as any });
    } catch (e) {
      alert("Failed to approve: " + (e as Error).message);
    }
  };

  const handleReject = async (mitigationId: string) => {
    if (!rejectNotes.trim()) return;
    try {
      await rejectMitigation({ mitigationId: mitigationId as any, notes: rejectNotes });
      setRejectDialog({ open: false, mitigationId: "" });
      setRejectNotes("");
    } catch (e) {
      alert("Failed to reject: " + (e as Error).message);
    }
  };

  const handleImplement = async (mitigationId: string) => {
    if (!implementEvidenceRef.trim() || !implementNotes.trim()) return;
    try {
      await implementMitigation({
        mitigationId: mitigationId as any,
        implementationEvidenceRef: implementEvidenceRef as any,
        notes: implementNotes,
      });
      setImplementDialog({ open: false, mitigationId: "" });
      setImplementEvidenceRef("");
      setImplementNotes("");
    } catch (e) {
      alert("Failed to implement: " + (e as Error).message);
    }
  };

  const handleVerify = async (mitigationId: string) => {
    if (!verifyEvidenceRef.trim() || !verifyNotes.trim()) return;
    try {
      await verifyMitigationEffectiveness({
        mitigationId: mitigationId as any,
        effectivenessPercent: verifyEffectiveness,
        effectivenessEvidenceRef: verifyEvidenceRef as any,
        notes: verifyNotes,
      });
      setVerifyDialog({ open: false, mitigationId: "" });
      setVerifyEffectiveness(0);
      setVerifyEvidenceRef("");
      setVerifyNotes("");
    } catch (e) {
      alert("Failed to verify: " + (e as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => router.push(`/admin/projects/${risk.projectId}`)}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold">{risk.title}</h1>
            <p className="text-muted-foreground text-sm">Risk ID: {risk._id}</p>
          </div>
        </div>
        <Button variant="outline" onClick={() => router.push(`/admin/projects/${risk.projectId}`)}>
          Back to Risks
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Risk Level</CardTitle>
            <ShieldAlert className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <Badge className={`${riskLevel?.color || "bg-gray-100 text-gray-600"} text-lg`}>
              {riskLevel?.label || "Unknown"}
            </Badge>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Status</CardTitle>
            <Clock className="h-4 w-4" />
          </CardHeader>
          <CardContent>
            <Badge className={`${riskStatus?.color || "bg-gray-100 text-gray-600"} text-lg`}>
              {riskStatus?.label || "Unknown"}
            </Badge>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Category</CardTitle>
            <Search className="h-4 w-4" />
          </CardHeader>
          <CardContent>
            <Badge variant="outline" className="capitalize text-lg">
              {risk.category}
            </Badge>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Mitigations</CardTitle>
            <ShieldCheck className="h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{mitigationList.length}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Description</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">{risk.description}</p>
        </CardContent>
      </Card>

      {(() => {
            // Render document evidence section
            const hasDocumentEvidence = evidenceItems.some((e: any) => e.evidence?.fileName);
            const documentEvidence = evidenceItems.filter((e: any) => e.evidence?.fileName);

            // Render citizen voice evidence section
            const citizenEvidence = evidenceItems.filter((e: any) => e.evidenceType === "CITIZEN_VOICE");

            // Render historical analogues section
            const hasHistorical = historicalAnalogues.length > 0;

            return (
              <>
                {hasDocumentEvidence && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Document Evidence</CardTitle>
                      <CardDescription>Evidence extracted from project documents</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        {documentEvidence.map((ev: any, idx: number) => (
                          <div key={idx} className="border rounded p-3 bg-muted/30">
                            <div className="flex justify-between items-start">
                              <div>
                                <p className="font-medium text-sm">
                                  {ev.evidence?.fileName || ev.evidenceRef}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {ev.evidence?.documentType || "Document"} • {ev.evidence?.provenance}
                                </p>
                              </div>
                              <Badge variant="outline" className="text-xs">
                                DOCUMENTED
                              </Badge>
                            </div>
                            <p className="text-xs mt-2 line-clamp-2">
                              {ev.sourcePassage}
                            </p>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {citizenEvidence.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Citizen Feedback Evidence</CardTitle>
                      <CardDescription>Public concerns and comments</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        {citizenEvidence.map((ev: any, idx: number) => (
                          <div key={idx} className="border rounded p-3 bg-muted/30">
                            <div className="flex justify-between items-start">
                              <div>
                                <p className="font-medium text-sm line-clamp-1">
                                  {ev.evidence?.source === "web" ? "Web Submission" : ev.evidence?.source === "mobile" ? "Mobile Submission" : "API Submission"}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {new Date(ev.addedAt).toLocaleDateString()}
                                </p>
                              </div>
                              <Badge variant="outline" className="text-xs">
                                CITIZEN_VOICE
                              </Badge>
                            </div>
                            <p className="text-xs mt-2 line-clamp-2">
                              {ev.sourcePassage}
                            </p>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {hasHistorical && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Historical Analogues</CardTitle>
                      <CardDescription>Similar past cases with matching characteristics</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        {historicalAnalogues.map((hist: any, idx: number) => (
                          <div key={idx} className="border rounded p-3">
                            <div className="flex justify-between items-start">
                              <div>
                                <p className="font-medium text-sm line-clamp-1">
                                  {hist.historicalEvidence?.title}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {hist.historicalEvidence?.source}
                                </p>
                              </div>
                              <div className="flex flex-col items-end gap-1">
                                <Badge variant="outline" className="text-xs">
                                  HISTORICAL_ANALOG
                                </Badge>
                                {hist.matchScore && (
                                  <span className="text-xs text-muted-foreground">
                                    Match: {Math.round(hist.matchScore * 100)}%
                                  </span>
                                )}
                              </div>
                            </div>
                            {hist.matchStrength && (
                              <Badge className="text-xs mt-2 bg-secondary/50">
                                Strength: {hist.matchStrength}
                              </Badge>
                            )}
                            {hist.matchingAttributes && hist.matchingAttributes.length > 0 && (
                              <div className="mt-2">
                                <p className="text-xs font-medium text-muted-foreground">Matching attributes:</p>
                                <ul className="text-xs text-muted-foreground list-disc list-inside">
                                  {hist.matchingAttributes.slice(0, 3).map((attr: string, i: number) => (
                                    <li key={i}>{attr}</li>
                                  ))}
                                  {hist.matchingAttributes.length > 3 && (
                                    <li>...and {hist.matchingAttributes.length - 3} more</li>
                                  )}
                                </ul>
                              </div>
                            )}
                            {hist.contributingFactors && hist.contributingFactors.length > 0 && (
                              <div className="mt-2">
                                <p className="text-xs font-medium text-muted-foreground">Contributing factors:</p>
                                <p className="text-xs text-muted-foreground">
                                  {hist.contributingFactors.map((f: any) => f.reasoning).join("; ")}
                                </p>
                              </div>
                            )}
                            {hist.historicalEvidence?.content && (
                              <p className="text-xs mt-2 p-2 bg-muted/20 rounded">
                                {hist.historicalEvidence.content.substring(0, 200)}...
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {evidenceItems.length === 0 && !hasHistorical && (
                  <Card>
                    <CardContent className="pt-6 text-center">
                      <FileText className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                      <p className="text-muted-foreground mb-2">No evidence linked to this risk yet</p>
                      <p className="text-sm text-muted-foreground">
                        Evidence will appear here when documents are processed or citizen feedback generates risks.
                      </p>
                    </CardContent>
                  </Card>
                )}
              </>
            );
          })()}

      {risk.scoreBreakdown && (
        <Card>
          <CardHeader>
            <CardTitle>Risk Score Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {Object.entries(risk.scoreBreakdown).map(([key, value]) => (
              <div key={key} className="space-y-1">
                <div className="flex justify-between text-sm">
                  <span className="capitalize font-medium">{key.replace(/([A-Z])/g, " $1")}</span>
                  <span>{(value as number).toFixed(1)}</span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-500"
                    style={{ width: `${(value as number) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="flex justify-between items-center">
        <CardTitle className="text-xl">Mitigations</CardTitle>
        <Button onClick={() => setShowProposeDialog(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Propose Mitigation
        </Button>
      </div>

      {mitigationList.length === 0 ? (
        <Card>
          <CardContent className="pt-6 text-center">
            <Shield className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground mb-2">No mitigations proposed yet</p>
            <p className="text-sm text-muted-foreground">Click "Propose Mitigation" to add one</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {mitigationList.map((mitigation: any) => {
            const status = MITIGATION_STATUSES.find(s => s.value === mitigation.status);
            const effectiveness = MITIGATION_EFFECTIVENESS.find(e => e.value === mitigation.effectivenessLevel);

            return (
              <Card key={mitigation._id} className="border-l-4" style={{ borderColor: status?.color?.replace("bg-", "border-") || "border-gray-400" }}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <CardTitle className="text-base">{mitigation.title}</CardTitle>
                      <CardDescription className="text-xs">
                        <Badge className={`${status?.color || "bg-gray-100 text-gray-600"} text-xs`}>
                          {status?.label || "Unknown"}
                        </Badge>
                        {mitigation.effectivenessLevel && (
                          <Badge className={`${effectiveness?.color || "bg-gray-100 text-gray-600"} text-xs ml-1`}>
                            {effectiveness?.label || "Not Assessed"}
                          </Badge>
                        )}
                        {mitigation.effectivenessPercent !== undefined && (
                          <Badge variant="outline" className="ml-1">
                            {mitigation.effectivenessPercent}% Effective
                          </Badge>
                        )}
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0 space-y-3">
                  <p className="text-sm text-muted-foreground">{mitigation.description}</p>

                  <div className="grid gap-2 sm:grid-cols-3 text-xs text-muted-foreground">
                    <div><span className="font-medium">Cost: </span>{mitigation.estimatedCost ? `$${mitigation.estimatedCost.toLocaleString()}` : "N/A"}</div>
                    <div><span className="font-medium">Timeline: </span>{mitigation.estimatedTimelineDays ? `${mitigation.estimatedTimelineDays} days` : "N/A"}</div>
                    <div><span className="font-medium">Proposed: </span>{formatDate(mitigation.createdAt)}</div>
                  </div>

                  {mitigation.reviewHistory && mitigation.reviewHistory.length > 0 && (
                    <div className="border-t pt-3">
                      <p className="font-medium text-sm mb-2">Review History</p>
                      <div className="space-y-1 text-xs">
                        {mitigation.reviewHistory.map((entry: any, idx: number) => (
                          <div key={idx} className="flex items-center gap-2 text-muted-foreground">
                            <Badge variant="outline" className="capitalize text-[10px]">{entry.action}</Badge>
                            <span>{formatDate(entry.performedAt)}</span>
                            {entry.notes && <span>- {entry.notes}</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {mitigation.implementationEvidenceRef && (
                    <div className="border-t pt-3 bg-green-50 rounded p-3">
                      <p className="font-medium text-sm text-green-800 mb-1">Implemented</p>
                      <p className="text-xs text-green-700">Evidence: {mitigation.implementationEvidenceRef}</p>
                      {mitigation.reviewHistory && mitigation.reviewHistory.find((e: any) => e.action === "implemented") && (
                        <p className="text-xs text-green-700 mt-1">
                          {mitigation.reviewHistory.find((e: any) => e.action === "implemented")?.notes}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2 border-t">
                    {mitigation.status === "proposed" && (
                      <>
                        <Button size="sm" onClick={() => handleApprove(mitigation._id)}>
                          <UserCheck className="h-3 w-3 mr-1" />
                          Approve
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setRejectDialog({ open: true, mitigationId: mitigation._id })}>
                          <UserX className="h-3 w-3 mr-1" />
                          Reject
                        </Button>
                      </>
                    )}
                    {mitigation.status === "approved" && (
                      <>
                        <Button size="sm" onClick={() => setImplementDialog({ open: true, mitigationId: mitigation._id })}>
                          <Play className="h-3 w-3 mr-1" />
                          Implement
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setRejectDialog({ open: true, mitigationId: mitigation._id })}>
                          <UserX className="h-3 w-3 mr-1" />
                          Reject
                        </Button>
                      </>
                    )}
                    {mitigation.status === "implemented" && mitigation.effectivenessLevel === "NOT_ASSESSED" && (
                      <Button size="sm" onClick={() => setVerifyDialog({ open: true, mitigationId: mitigation._id })}>
                        <CheckCheck className="h-3 w-3 mr-1" />
                        Verify Effectiveness
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={showProposeDialog} onOpenChange={setShowProposeDialog}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Propose Mitigation</DialogTitle>
            <DialogDescription>Add a new mitigation candidate from a template</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Mitigation Template ID *</label>
              <Input value={proposeTemplateId} onChange={(e) => setProposeTemplateId(e.target.value)} placeholder="mitigation_abc123..." />
              <p className="text-xs text-muted-foreground">Enter the ID of a mitigation template from the mitigations table</p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Description / Notes *</label>
              <Textarea value={proposeDescription} onChange={(e) => setProposeDescription(e.target.value)} placeholder="Supporting rationale" rows={3} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-medium">Evidence Type</label>
                <Select value={proposeEvidenceType} onValueChange={setProposeEvidenceType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="verified_fact">Verified Fact</SelectItem>
                    <SelectItem value="reported_concern">Reported Concern</SelectItem>
                    <SelectItem value="inferred_relationship">Inferred Relationship</SelectItem>
                    <SelectItem value="unverified_hypothesis">Unverified Hypothesis</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Evidence Ref (optional)</label>
                <Input value={proposeEvidenceRef} onChange={(e) => setProposeEvidenceRef(e.target.value)} placeholder="document_... or feedback_..." />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowProposeDialog(false)}>Cancel</Button>
            <Button onClick={handlePropose}>Propose</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={rejectDialog.open} onOpenChange={(open) => setRejectDialog({ ...rejectDialog, open })}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Reject Mitigation</DialogTitle>
            <DialogDescription>Provide a reason for rejection</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Reason *</label>
              <Textarea value={rejectNotes} onChange={(e) => setRejectNotes(e.target.value)} placeholder="Explain why this mitigation is being rejected" rows={4} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectDialog({ open: false, mitigationId: "" })}>Cancel</Button>
            <Button variant="destructive" onClick={() => handleReject(rejectDialog.mitigationId)}>Reject</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={implementDialog.open} onOpenChange={(open) => setImplementDialog({ ...implementDialog, open })}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Implement Mitigation</DialogTitle>
            <DialogDescription>Record implementation with evidence reference</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Implementation Evidence Ref *</label>
              <Input value={implementEvidenceRef} onChange={(e) => setImplementEvidenceRef(e.target.value)} placeholder="Document ID or Feedback ID" />
              <p className="text-xs text-muted-foreground">Enter the document or feedback ID that proves implementation</p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Notes *</label>
              <Textarea value={implementNotes} onChange={(e) => setImplementNotes(e.target.value)} placeholder="Implementation details" rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setImplementDialog({ open: false, mitigationId: "" })}>Cancel</Button>
            <Button onClick={() => handleImplement(implementDialog.mitigationId)}>Implement</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={verifyDialog.open} onOpenChange={(open) => setVerifyDialog({ ...verifyDialog, open })}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Verify Effectiveness</DialogTitle>
            <DialogDescription>Assess mitigation effectiveness with evidence</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Effectiveness (%) *</label>
              <Input type="number" min={0} max={100} value={verifyEffectiveness} onChange={(e) => setVerifyEffectiveness(parseInt(e.target.value))} placeholder="80" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Effectiveness Evidence Ref *</label>
              <Input value={verifyEvidenceRef} onChange={(e) => setVerifyEvidenceRef(e.target.value)} placeholder="Document ID or Feedback ID" />
              <p className="text-xs text-muted-foreground">Evidence supporting the effectiveness assessment</p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Notes *</label>
              <Textarea value={verifyNotes} onChange={(e) => setVerifyNotes(e.target.value)} placeholder="Assessment methodology and rationale" rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVerifyDialog({ open: false, mitigationId: "" })}>Cancel</Button>
            <Button onClick={() => handleVerify(verifyDialog.mitigationId)}>Verify</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default RiskDetailPage;