import Link from "next/link";
import {
  ORGANISATION_NAME,
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
} from "@/lib/site-config";

const FAQ = [
  {
    q: "Who can create an account?",
    a: "Anyone can register as a citizen. Department admins, project managers, analysts and administrators are given access by a platform administrator. You cannot choose an official role when you sign up.",
  },
  {
    q: "Can I see projects without logging in?",
    a: "Yes. Published projects can be browsed by anyone. You need a citizen account to share feedback, ask questions or download public documents.",
  },
  {
    q: "Which languages are supported?",
    a: "English, Telugu in Telugu script, Telugu in English letters, Kannada in Kannada script and Kannada in English letters.",
  },
  {
    q: "What happens to my feedback?",
    a: "It is attached to the project, grouped by topic using keyword rules, and reviewed by analysts. Officials use it together with project documents and historical evidence. Decisions stay with officials.",
  },
  {
    q: "Is the question and answer feature an AI chatbot?",
    a: "No. Answers are assembled by keyword search over a project's public information and public documents, and each answer shows its sources. When nothing relevant is found, it says so.",
  },
  {
    q: "I forgot my password. What do I do?",
    a: "Use the Forgot password page. The platform does not send emails, so an administrator gives you a one-time link after confirming who you are. The link works for one hour.",
  },
];

export function HelpView({ browseHref }: { browseHref: string }) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-3xl font-semibold">
          Help and support
        </h1>
        <p className="text-muted-foreground">
          Answers to common questions, and how your information is handled.
        </p>
      </div>

      <section
        id="faq"
        aria-labelledby="faq-title"
        className="flex flex-col gap-3 scroll-mt-20"
      >
        <h2 id="faq-title" className="text-xl font-semibold">
          Frequently asked questions
        </h2>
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
      </section>

      <section
        id="privacy"
        aria-labelledby="privacy-title"
        className="flex flex-col gap-2 scroll-mt-20"
      >
        <h2 id="privacy-title" className="text-xl font-semibold">
          Privacy summary
        </h2>
        <p className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
          This is a plain-language summary of how the platform behaves. The
          final policy text must be supplied and approved by {ORGANISATION_NAME}
          .
        </p>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>
            We keep your name, email, profile details and the feedback and
            questions you submit.
          </li>
          <li>
            Officials and analysts see your feedback under a pseudonym, not your
            name or email.
          </li>
          <li>
            Only an administrator can look up who wrote a piece of feedback, and
            must record a written reason that is audit-logged.
          </li>
          <li>Your profile is visible to you. Other citizens cannot see it.</li>
          <li>
            Passwords are stored by the authentication system in protected form.
            Staff cannot read them.
          </li>
        </ul>
      </section>

      <section
        id="terms"
        aria-labelledby="terms-title"
        className="flex flex-col gap-2 scroll-mt-20"
      >
        <h2 id="terms-title" className="text-xl font-semibold">
          Terms of use summary
        </h2>
        <p className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
          Summary only. The binding terms must be supplied and approved by{" "}
          {ORGANISATION_NAME}.
        </p>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>
            Share feedback honestly and respectfully. Abusive or unlawful
            content may be removed.
          </li>
          <li>
            Feedback informs officials. It does not decide a project, and it
            does not guarantee a change.
          </li>
          <li>
            Information on project pages comes from the responsible department.
            Historical examples show what happened elsewhere, not what will
            happen here.
          </li>
          <li>
            Do not try to access accounts, records or features you have not been
            given access to.
          </li>
        </ul>
      </section>

      <section
        id="contact"
        aria-labelledby="contact-title"
        className="flex flex-col gap-2 scroll-mt-20"
      >
        <h2 id="contact-title" className="text-xl font-semibold">
          Contact
        </h2>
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
            For a specific project, contact the responsible department named on
            its page. For account help, contact your platform administrator.
          </p>
        )}
        <Link
          href="/explore"
          className="w-fit text-sm text-primary hover:underline"
        >
          Browse projects
        </Link>
      </section>
    </div>
  );
}