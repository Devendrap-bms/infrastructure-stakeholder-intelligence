"use client";

import { useConvex, useConvexAuth, useQuery } from "convex/react";
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileX,
  MessageSquarePlus,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  type LoginRequiredAction,
  LoginRequiredDialog,
} from "@/components/app/login-required-dialog";
import { EmptyState, ListSkeleton, Notice } from "@/components/app/page-states";
import { QaConversation } from "@/components/app/qa-conversation";
import { SheetHeader } from "@/components/app/sheet-header";
import { ProgressBar } from "@/components/motion/progress-bar";
import { Reveal } from "@/components/motion/reveal";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/convex-client";
import {
  categoryLabel,
  formatDate,
  formatRupees,
  placeLine,
} from "@/lib/domain";
import { homePathForRole } from "@/lib/nav";
import type {
  PublicDocument,
  PublicFeedbackSummary,
  PublicProject,
} from "@/lib/types";
import type { Id } from "../../../convex/_generated/dataModel";

const STATUS_LABELS: Record<PublicProject["status"], string> = {
  planning: "In planning",
  active: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

const PROJECT_FAQ = [
  {
    q: "Who sees my feedback?",
    a: "Officials and analysts review it. They see a pseudonym such as Citizen-4F2A9C, not your name or email.",
  },
  {
    q: "Which languages can I use?",
    a: "English, Telugu, Telugu in English letters, Kannada and Kannada in English letters.",
  },
  {
    q: "Does feedback change the project automatically?",
    a: "No. Feedback informs officials. Decisions on the project stay with the responsible department.",
  },
];

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Reveal>
      <section
        aria-labelledby={id}
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 md:p-6"
      >
        <h2 id={id} className="text-xl font-semibold">
          {title}
        </h2>
        {children}
      </section>
    </Reveal>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value}</dd>
    </div>
  );
}

function Documents({
  projectId,
  signedIn,
}: {
  projectId: Id<"projects">;
  signedIn: boolean;
}) {
  const convex = useConvex();
  const documents = useQuery(api.documents.listPublicProjectDocuments, {
    projectId,
  }) as PublicDocument[] | undefined;
  const [busy, setBusy] = useState<string | null>(null);

  async function download(documentId: Id<"documents">) {
    setBusy(documentId);
    try {
      const result = await convex.query(api.documents.getPublicDocumentUrl, {
        documentId,
      });
      window.open(result.downloadUrl, "_blank", "noopener");
    } catch {
      toast.error("This document could not be opened.");
    } finally {
      setBusy(null);
    }
  }

  if (documents === undefined) return <ListSkeleton rows={2} />;
  if (documents.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No public documents have been shared for this project.
      </p>
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
      {documents.map((doc) => (
        <li
          key={doc._id}
          className="flex items-center justify-between gap-3 px-3 py-2.5"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{doc.fileName}</p>
            <p className="text-xs text-muted-foreground">
              {doc.documentType} · {(doc.fileSize / 1024).toFixed(0)} KB ·{" "}
              {formatDate(doc.uploadedAt)}
            </p>
          </div>
          {signedIn ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy === doc._id}
              onClick={() => download(doc._id)}
            >
              <Download aria-hidden />{" "}
              {busy === doc._id ? "Opening…" : "Download"}
            </Button>
          ) : (
            <Link
              href="/auth/login"
              className="text-xs text-primary hover:underline"
            >
              Log in to download
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

function ConcernSummary({
  summary,
}: {
  summary: NonNullable<PublicFeedbackSummary>;
}) {
  const rows = Object.entries(summary.byCategory).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map(([, n]) => n));
  if (summary.total === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No feedback has been shared yet. Be the first.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {summary.total} {summary.total === 1 ? "person has" : "people have"}{" "}
        shared feedback. Only counts are shown here; individual comments are not
        public.
      </p>
      <ul className="flex flex-col gap-2.5">
        {rows.map(([key, count]) => (
          <li key={key} className="flex flex-col gap-1">
            <div className="flex justify-between text-sm">
              <span>{categoryLabel(key)}</span>
              <span className="tabular-nums text-muted-foreground">
                {count}
              </span>
            </div>
            <ProgressBar
              value={count / max}
              label={`${categoryLabel(key)}: ${count}`}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProjectDetailsView({
  base,
  variant,
}: {
  base: string;
  variant: "public" | "citizen";
}) {
  const router = useRouter();
  const params = useParams<{ projectId: string }>();
  const [prompt, setPrompt] = useState<LoginRequiredAction | null>(null);
  const projectId = params.projectId as Id<"projects">;
  const { isLoading, isAuthenticated } = useConvexAuth();
  const status = useQuery(api.users.getRegistrationStatus, {});
  const project = useQuery(api.projects.getPublishedProject, { projectId }) as
    | PublicProject
    | null
    | undefined;
  const summary = useQuery(api.citizen_portal.getPublicFeedbackSummary, {
    projectId,
  }) as PublicFeedbackSummary | undefined;

  const signedIn = !isLoading && isAuthenticated && !!status?.authenticated;
  const role = status?.role ?? null;
  const isCitizen =
    signedIn && role === "citizen" && !!status?.registrationCompleted;

  useEffect(() => {
    if (variant === "public" && isCitizen) {
      router.replace(`/citizen/explore/${projectId}`);
    }
  }, [variant, isCitizen, projectId, router]);

  if (project === undefined) return <ListSkeleton rows={4} />;
  if (project === null) {
    return (
      <EmptyState
        icon={FileX}
        title="This project is not available"
        description="It may not exist, or it has not been published for public viewing."
        action={
          <Link
            href="/explore"
            className={buttonVariants({ variant: "outline" })}
          >
            Back to projects
          </Link>
        }
      />
    );
  }

  const place = placeLine([project.city, project.district, project.state]);
  const { lat, lng } = project.location;
  const mapUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=15/${lat}/${lng}`;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/explore"
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> All projects
      </Link>

      <SheetHeader
        title={project.name}
        description={
          project.description.length > 220
            ? `${project.description.slice(0, 220)}…`
            : project.description
        }
        meta={[
          {
            label: "Department",
            value: project.departmentName ?? "Not published",
          },
          { label: "Status", value: STATUS_LABELS[project.status] },
          { label: "Published", value: formatDate(project.publishedAt) },
          { label: "Category", value: project.category ?? "Not published" },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-6">
          <Section id="overview" title="Project overview">
            <p className="whitespace-pre-line text-sm">{project.description}</p>
            <dl className="grid gap-4 sm:grid-cols-3">
              <Fact
                label="Category"
                value={project.category ?? "Not published"}
              />
              <Fact
                label="Project type"
                value={project.projectType ?? "Not published"}
              />
              <Fact
                label="Responsible department"
                value={project.departmentName ?? "Not published"}
              />
            </dl>
          </Section>

          <Section id="objectives" title="Objectives and expected benefits">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <h3 className="text-sm font-medium">Objectives</h3>
                <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
                  {project.objectives ?? "Not published for this project."}
                </p>
              </div>
              <div>
                <h3 className="text-sm font-medium">Expected benefits</h3>
                <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
                  {project.expectedBenefits ??
                    "Not published for this project."}
                </p>
              </div>
            </div>
          </Section>

          <Section id="location" title="Project location">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact
                label="Address"
                value={project.location.address ?? "Not published"}
              />
              <Fact label="Area" value={place || "Not published"} />
              <Fact
                label="Communities affected"
                value={project.affectedCommunities ?? "Not published"}
              />
            </dl>
            <a
              href={mapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit items-center gap-1 text-sm text-primary hover:underline"
            >
              View on OpenStreetMap{" "}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          </Section>

          <Section id="timeline" title="Timeline and budget">
            <dl className="grid gap-4 sm:grid-cols-3">
              <Fact
                label="Planned start"
                value={formatDate(project.startDate)}
              />
              <Fact
                label="Expected completion"
                value={formatDate(project.expectedEndDate)}
              />
              <Fact
                label="Estimated budget"
                value={
                  project.estimatedBudget != null
                    ? formatRupees(project.estimatedBudget)
                    : "Not made public"
                }
              />
            </dl>
          </Section>

          <Section id="documents" title="Supporting public documents">
            <Documents projectId={projectId} signedIn={signedIn} />
          </Section>

          <Section id="updates" title="Project updates">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact label="Published" value={formatDate(project.publishedAt)} />
              <Fact
                label="Last updated"
                value={formatDate(project.updatedAt)}
              />
            </dl>
            <p className="text-sm text-muted-foreground">
              Detailed update notices are not available yet. Check this page for
              changes.
            </p>
          </Section>

          <Section id="feedback-summary" title="Citizen feedback">
            {summary === undefined ? (
              <ListSkeleton rows={1} />
            ) : summary ? (
              <ConcernSummary summary={summary} />
            ) : null}
          </Section>

          <Section id="faq" title="Frequently asked questions">
            <div className="flex flex-col divide-y divide-border">
              {PROJECT_FAQ.map((item) => (
                <details key={item.q} className="group py-2">
                  <summary className="cursor-pointer select-none text-sm font-medium">
                    {item.q}
                  </summary>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          </Section>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
          <section
            aria-labelledby="participate"
            className="flex flex-col gap-3 rounded-md border border-border border-t-2 border-t-primary bg-card p-4"
          >
            <h2 id="participate" className="text-lg font-semibold">
              Take part
            </h2>
            {isCitizen ? (
              <Link
                href={`/citizen/explore/${projectId}/feedback`}
                className={buttonVariants({ size: "lg" })}
              >
                <MessageSquarePlus aria-hidden /> Submit feedback
              </Link>
            ) : signedIn && role && role !== "citizen" ? (
              <Notice>
                Feedback and questions are for citizen accounts. You are signed
                in as an official.
                <Link
                  href={homePathForRole(role)}
                  className="mt-1 block font-medium text-primary hover:underline"
                >
                  Go to your dashboard
                </Link>
              </Notice>
            ) : signedIn ? (
              <Link
                href="/complete-profile"
                className={buttonVariants({ size: "lg" })}
              >
                Finish your profile to take part
              </Link>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  You can read everything here without an account. Sharing
                  feedback needs a free citizen account.
                </p>
                <Button size="lg" onClick={() => setPrompt("feedback")}>
                  <MessageSquarePlus aria-hidden /> Submit feedback
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  Already have an account?{" "}
                  <Link
                    href={`/auth/login?next=${encodeURIComponent(`/citizen/explore/${projectId}`)}`}
                    className="text-primary hover:underline"
                  >
                    Log in
                  </Link>
                </p>
              </>
            )}
          </section>

          {isCitizen ? (
            <section
              aria-labelledby="ask"
              className="flex flex-col gap-3 rounded-md border border-border bg-card p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 id="ask" className="text-lg font-semibold">
                  Ask a question
                </h2>
                <Link
                  href={`/citizen/explore/${projectId}/qa`}
                  className="text-xs text-primary hover:underline"
                >
                  Full page
                </Link>
              </div>
              <QaConversation
                projectId={projectId}
                compact
                base="/citizen/explore"
              />
            </section>
          ) : (
            <section
              aria-labelledby="ask-locked"
              className="flex flex-col gap-2 rounded-md border border-border bg-card p-4"
            >
              <h2 id="ask-locked" className="text-lg font-semibold">
                Ask a question
              </h2>
              <p className="text-sm text-muted-foreground">
                Signed-in citizens can ask about this project in English, Telugu
                or Kannada and see where each answer comes from.
              </p>
              <Button variant="outline" onClick={() => setPrompt("question")}>
                Ask a question
              </Button>
            </section>
          )}
        </aside>
      </div>
      <LoginRequiredDialog
        open={prompt !== null}
        onOpenChange={(open) => {
          if (!open) setPrompt(null);
        }}
        projectId={projectId}
        action={prompt ?? "feedback"}
      />
    </div>
  );
}