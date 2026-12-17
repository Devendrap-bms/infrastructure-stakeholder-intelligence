import Link from "next/link";
import {
  ORGANISATION_NAME,
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
} from "@/lib/site-config";

export default function ContactPage() {
  const hasDetails = !!(SUPPORT_EMAIL || SUPPORT_PHONE);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-3xl font-semibold">Contact us</h1>
        <p className="text-muted-foreground">
          Who to reach, depending on what you need.
        </p>
      </div>

      <section
        aria-labelledby="platform"
        className="flex flex-col gap-2 rounded-md border border-border bg-card p-4 md:p-6"
      >
        <h2 id="platform" className="text-lg font-semibold">
          The platform and your account
        </h2>
        {hasDetails ? (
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
            Contact your platform administrator for help with your account or a
            password reset.
          </p>
        )}
        <Link
          href="/help"
          className="w-fit text-sm text-primary hover:underline"
        >
          Read the help pages
        </Link>
      </section>

      <section
        aria-labelledby="project"
        className="flex flex-col gap-2 rounded-md border border-border bg-card p-4 md:p-6"
      >
        <h2 id="project" className="text-lg font-semibold">
          A specific project
        </h2>
        <p className="text-sm text-muted-foreground">
          Questions about a project's plans, budget or timeline go to the
          responsible department, which is named on each project page. You can
          also share feedback or ask a question there once you have a citizen
          account.
        </p>
        <Link
          href="/explore"
          className="w-fit text-sm text-primary hover:underline"
        >
          Browse projects
        </Link>
      </section>

      <p className="text-xs text-muted-foreground">
        Contact details are set by {ORGANISATION_NAME}. Nothing on this page is
        collected from visitors.
      </p>
    </div>
  );
}