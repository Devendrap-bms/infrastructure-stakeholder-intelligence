"use client";

import { useQuery } from "convex/react";
import {
  ArrowRight,
  FileSearch,
  Languages,
  Layers,
  ListChecks,
  MessagesSquare,
  Scale,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { ProjectCard } from "@/components/app/project-card";
import { PublicFooter, PublicHeader } from "@/components/app/public-header";
import { Reveal } from "@/components/motion/reveal";
import { WordReveal } from "@/components/motion/word-reveal";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/convex-client";
import { LANGUAGE_NAMES } from "@/lib/domain";
import {
  ORGANISATION_NAME,
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
} from "@/lib/site-config";
import type { PublicProject } from "@/lib/types";

const GRID = {
  backgroundImage:
    "linear-gradient(var(--border) 1px, transparent 1px), linear-gradient(90deg, var(--border) 1px, transparent 1px)",
  backgroundSize: "40px 40px",
} as const;

const FEATURES = [
  {
    icon: Layers,
    title: "Project publishing",
    text: "Officials prepare projects as drafts, move them to planned, and publish only when ready.",
  },
  {
    icon: Languages,
    title: "Five language variants",
    text: "Feedback and questions work in English, Telugu, Kannada and their Roman-letter forms.",
  },
  {
    icon: MessagesSquare,
    title: "Grounded questions",
    text: "Citizens ask about a project and see which public document or fact each answer comes from.",
  },
  {
    icon: FileSearch,
    title: "Historical evidence",
    text: "Officials can compare a project with documented cases from earlier infrastructure work.",
  },
  {
    icon: ListChecks,
    title: "Transparent priorities",
    text: "Priorities come with their reasons, not just a number of submissions.",
  },
  {
    icon: ShieldCheck,
    title: "Pseudonymous feedback",
    text: "Officials see a pseudonym. Identity is restricted and every lookup is logged.",
  },
];

const EVIDENCE = [
  {
    label: "Documented",
    text: "Stated in a project or historical document, with its source.",
  },
  {
    label: "Citizen voice",
    text: "Reported by citizens in their own feedback.",
  },
  {
    label: "Pattern inferred",
    text: "A pattern noticed across several items. Not verified.",
  },
  {
    label: "Historical analogy",
    text: "What happened on a comparable project elsewhere. Context, not proof.",
  },
];

const FAQ = [
  {
    q: "Who decides what happens to a project?",
    a: "The responsible department. The platform organises evidence and feedback; it does not make decisions.",
  },
  {
    q: "Do I need an account to look at projects?",
    a: "No. You need a free citizen account to share feedback, ask questions or download public documents.",
  },
  {
    q: "Is my feedback anonymous?",
    a: "Officials see a pseudonym, not your name or email. You can still follow your own feedback.",
  },
  {
    q: "Is the question feature an AI chatbot?",
    a: "No. It searches a project's public information and shows its sources. If it finds nothing, it says so.",
  },
];

function FeaturedProjects() {
  const projects = useQuery(api.projects.listPublishedProjects, {}) as
    | PublicProject[]
    | undefined;
  const latest = [...(projects ?? [])]
    .sort(
      (a, b) => (b.publishedAt ?? b.updatedAt) - (a.publishedAt ?? a.updatedAt),
    )
    .slice(0, 3);

  if (projects === undefined) {
    return (
      <p className="text-sm text-muted-foreground" aria-live="polite">
        Loading projects…
      </p>
    );
  }
  if (latest.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-border p-6 text-sm text-muted-foreground">
        No projects have been published yet. They will appear here as
        departments publish them.
      </p>
    );
  }
  return (
    <ul className="grid gap-4 md:grid-cols-3">
      {latest.map((project) => (
        <li key={project._id}>
          <ProjectCard project={project} />
        </li>
      ))}
    </ul>
  );
}

function SectionHead({
  id,
  title,
  intro,
}: {
  id: string;
  title: string;
  intro?: string;
}) {
  return (
    <div className="flex max-w-2xl flex-col gap-2">
      <h2 id={id} className="font-heading text-3xl font-semibold">
        {title}
      </h2>
      {intro ? <p className="text-muted-foreground">{intro}</p> : null}
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <PublicHeader />
      <main id="main" className="flex-1">
        {/* 2. Hero */}
        <section
          aria-labelledby="hero-title"
          className="relative border-b border-border"
          style={GRID}
        >
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 md:py-24 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-center">
            <div className="flex flex-col gap-6 bg-background/85 py-2 pr-2">
              <h1
                id="hero-title"
                className="font-heading text-4xl font-semibold leading-tight md:text-5xl"
              >
                <WordReveal text="Infrastructure decisions, informed by the people they affect." />
              </h1>
              <p className="max-w-[55ch] text-lg text-muted-foreground">
                Citizens share concerns in their own language. Officials see
                them next to project documents and historical evidence, and make
                the final call.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/explore"
                  className={buttonVariants({ size: "lg" })}
                >
                  Explore projects <ArrowRight aria-hidden />
                </Link>
                <Link
                  href="/auth/login"
                  className={buttonVariants({ variant: "outline", size: "lg" })}
                >
                  Log in
                </Link>
                <Link
                  href="/auth/signup"
                  className={buttonVariants({ variant: "ghost", size: "lg" })}
                >
                  Sign up
                </Link>
              </div>
            </div>
            <figure
              className="rounded-md border border-border border-t-2 border-t-primary bg-card p-4 shadow-sm"
              aria-label="How information flows through the platform"
            >
              <ol className="flex flex-col gap-2 text-sm">
                {[
                  "Project documents",
                  "Citizen feedback",
                  "Historical evidence",
                ].map((item) => (
                  <li
                    key={item}
                    className="rounded-sm border border-border bg-muted px-3 py-2"
                  >
                    {item}
                  </li>
                ))}
                <li aria-hidden className="text-center text-muted-foreground">
                  ↓
                </li>
                <li className="rounded-sm border border-dashed border-primary px-3 py-2 font-medium text-primary">
                  Evidence review by analysts
                </li>
                <li aria-hidden className="text-center text-muted-foreground">
                  ↓
                </li>
                <li className="rounded-sm bg-primary px-3 py-2 font-medium text-primary-foreground">
                  Official decision
                </li>
              </ol>
              <figcaption className="mt-3 text-xs text-muted-foreground">
                The platform supports officials. It never decides for them.
              </figcaption>
            </figure>
          </div>
        </section>

        {/* 3. Introduction */}
        <section
          aria-labelledby="intro-title"
          className="mx-auto max-w-6xl px-4 py-16"
        >
          <SectionHead
            id="intro-title"
            title="One place for projects, voices and evidence"
            intro="Infrastructure planning often hears from citizens too late, and learns from past projects too little. This platform connects both to the officials who decide."
          />
        </section>

        {/* 4. How it works */}
        <section
          id="how-it-works"
          aria-labelledby="how-title"
          className="scroll-mt-16 border-y border-border bg-muted/40"
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16">
            <Reveal>
              <SectionHead id="how-title" title="How it works" />
            </Reveal>
            <div className="grid gap-6 md:grid-cols-2">
              <Reveal>
                <div className="flex h-full flex-col gap-3 rounded-md border border-border bg-card p-5">
                  <h3 className="text-lg font-semibold">For officials</h3>
                  <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
                    <li>Create a project and upload its documents.</li>
                    <li>Review it, set it to planned, then publish.</li>
                    <li>Read citizen feedback and historical evidence.</li>
                    <li>Review the priorities and decide.</li>
                  </ol>
                </div>
              </Reveal>
              <Reveal delay={0.08}>
                <div className="flex h-full flex-col gap-3 rounded-md border border-border bg-card p-5">
                  <h3 className="text-lg font-semibold">For citizens</h3>
                  <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
                    <li>Create a free account and complete your profile.</li>
                    <li>Find a published project near you.</li>
                    <li>Share feedback or ask a question in your language.</li>
                    <li>Follow what happens to your feedback.</li>
                  </ol>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* 5. Features */}
        <section
          aria-labelledby="features-title"
          className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16"
        >
          <Reveal>
            <SectionHead id="features-title" title="What the platform does" />
          </Reveal>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature, index) => (
              <li key={feature.title}>
                <Reveal
                  delay={Math.min(index, 5) * 0.05}
                  y={10}
                  className="h-full"
                >
                  <div className="flex h-full flex-col gap-2 rounded-md border border-border bg-card p-5">
                    <feature.icon
                      className="h-6 w-6 text-primary"
                      aria-hidden
                    />
                    <h3 className="font-semibold">{feature.title}</h3>
                    <p className="text-sm text-muted-foreground">
                      {feature.text}
                    </p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>
        </section>

        {/* 6. Infrastructure projects */}
        <section
          aria-labelledby="projects-title"
          className="border-y border-border bg-muted/40"
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-16">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <SectionHead
                id="projects-title"
                title="Infrastructure projects"
                intro="The latest projects published for public view."
              />
              <Link
                href="/explore"
                className={buttonVariants({ variant: "outline" })}
              >
                See all projects
              </Link>
            </div>
            <FeaturedProjects />
          </div>
        </section>

        {/* 7. Multilingual feedback */}
        <section
          aria-labelledby="language-title"
          className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-16"
        >
          <SectionHead
            id="language-title"
            title="Feedback in the way you write"
            intro="Write in native script or in English letters. The platform detects the language and script, and keeps your original words unchanged."
          />
          <ul className="flex flex-wrap gap-2">
            {Object.values(LANGUAGE_NAMES).map((name) => (
              <li
                key={name}
                className="rounded-sm border border-border bg-card px-3 py-1.5 text-sm"
              >
                {name}
              </li>
            ))}
          </ul>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Grouping by topic currently uses keyword rules, not a trained model,
            and analysts review anything uncertain.
          </p>
        </section>

        {/* 8. Risk and evidence */}
        <section
          aria-labelledby="evidence-title"
          className="border-y border-border bg-muted/40"
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16">
            <Reveal>
              <SectionHead
                id="evidence-title"
                title="Risk analysis with honest evidence"
                intro="Every piece of evidence shows where it came from. Historical cases are context, not a prediction. If severity was never documented, none is shown."
              />
            </Reveal>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {EVIDENCE.map((item, index) => (
                <li key={item.label}>
                  <Reveal delay={index * 0.05} y={10} className="h-full">
                    <div className="flex h-full flex-col gap-1 rounded-md border border-border bg-card p-4">
                      <span className="flex items-center gap-2 font-semibold">
                        <Scale className="h-4 w-4 text-primary" aria-hidden />{" "}
                        {item.label}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {item.text}
                      </span>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 9. Citizen engagement */}
        <section
          aria-labelledby="engage-title"
          className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-16"
        >
          <SectionHead
            id="engage-title"
            title="Your voice, on the record"
            intro="Create a citizen account to share feedback, ask questions about a project and follow what happens next."
          />
          <div className="flex flex-wrap gap-3">
            <Link
              href="/auth/signup"
              className={buttonVariants({ size: "lg" })}
            >
              Create a citizen account
            </Link>
            <Link
              href="/explore"
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              Browse projects first
            </Link>
          </div>
        </section>

        {/* 10. FAQ */}
        <section
          id="faq"
          aria-labelledby="faq-title"
          className="scroll-mt-16 border-y border-border bg-muted/40"
        >
          <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-16">
            <SectionHead id="faq-title" title="Frequently asked questions" />
            <div className="flex flex-col divide-y divide-border rounded-md border border-border bg-card px-4">
              {FAQ.map((item) => (
                <details key={item.q} className="py-3">
                  <summary className="cursor-pointer select-none text-sm font-medium">
                    {item.q}
                  </summary>
                  <p className="mt-2 text-sm text-muted-foreground">{item.a}</p>
                </details>
              ))}
            </div>
            <Link
              href="/help"
              className="w-fit text-sm text-primary hover:underline"
            >
              More in Help and support
            </Link>
          </div>
        </section>

        {/* 11. About */}
        <section
          id="about"
          aria-labelledby="about-title"
          className="mx-auto flex max-w-3xl scroll-mt-16 flex-col gap-3 px-4 py-16"
        >
          <SectionHead id="about-title" title="About the platform" />
          <p className="text-muted-foreground">
            Infrastructure Stakeholder Intelligence brings stakeholder analysis
            and risk intelligence into infrastructure planning. It organises
            project documents, citizen feedback and historical evidence so that
            officials can weigh them openly. Evidence is labelled by source, and
            final authority stays with {ORGANISATION_NAME}.
          </p>
        </section>

        {/* 12. Contact */}
        <section
          id="contact"
          aria-labelledby="contact-title"
          className="mx-auto flex max-w-3xl scroll-mt-16 flex-col gap-3 px-4 pb-16"
        >
          <SectionHead id="contact-title" title="Contact" />
          {SUPPORT_EMAIL || SUPPORT_PHONE ? (
            <ul className="space-y-1 text-sm">
              {SUPPORT_EMAIL ? (
                <li>
                  Email:{" "}
                  <a
                    className="text-primary underline"
                    href={`mailto:${SUPPORT_EMAIL}`}
                  >
                    {SUPPORT_EMAIL}
                  </a>
                </li>
              ) : null}
              {SUPPORT_PHONE ? <li>Phone: {SUPPORT_PHONE}</li> : null}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              For a specific project, contact the department named on its page.
              For account help, see{" "}
              <Link href="/contact" className="text-primary underline">
                Contact us
              </Link>
              .
            </p>
          )}
        </section>
      </main>
      {/* 13. Footer */}
      <PublicFooter />
    </div>
  );
}