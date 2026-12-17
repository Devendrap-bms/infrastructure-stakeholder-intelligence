import Link from "next/link";
import type { ReactNode } from "react";
import { BackButton } from "@/components/app/back-button";
import { BrandLockup } from "@/components/app/brand";
import { ThemeToggle } from "@/components/app/theme-toggle";

const GRID_BACKGROUND = {
  backgroundImage:
    "linear-gradient(var(--border) 1px, transparent 1px), linear-gradient(90deg, var(--border) 1px, transparent 1px)",
  backgroundSize: "32px 32px",
} as const;

export function AuthLayout({
  title,
  description,
  children,
  footer,
  showBack = true,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Hidden on pages where going back would only bounce the person forward again. */
  showBack?: boolean;
}) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[5fr_6fr]">
      <aside
        className="relative hidden flex-col justify-between border-r border-border bg-sidebar p-10 lg:flex"
        style={GRID_BACKGROUND}
      >
        <Link
          href="/"
          aria-label="Back to home"
          className="w-fit bg-sidebar pr-3"
        >
          <BrandLockup />
        </Link>
        <div className="flex max-w-md flex-col gap-4 bg-sidebar/90 py-4 pr-4">
          <h2 className="font-heading text-3xl font-semibold leading-tight">
            Evidence for better infrastructure decisions.
          </h2>
          <p className="text-muted-foreground">
            Citizens share concerns in English, Telugu or Kannada. Officials see
            them alongside project documents and historical evidence, and make
            the final call.
          </p>
        </div>
        <p className="w-fit bg-sidebar pr-3 text-xs text-muted-foreground">
          Official decision authority stays with the responsible department.
        </p>
      </aside>

      <div className="flex flex-col">
        <div className="flex items-center justify-between gap-2 p-4">
          <div className="flex items-center gap-2">
            {showBack ? <BackButton /> : null}
            <Link href="/" aria-label="Home" className="lg:hidden">
              <BrandLockup />
            </Link>
          </div>
          <ThemeToggle />
        </div>
        <main
          id="main"
          className="flex flex-1 items-center justify-center px-4 pb-12"
        >
          <div className="flex w-full max-w-md flex-col gap-6">
            <div className="flex flex-col gap-1">
              <h1 className="font-heading text-2xl font-semibold">{title}</h1>
              {description ? (
                <p className="text-sm text-muted-foreground">{description}</p>
              ) : null}
            </div>
            {children}
            {footer ? (
              <div className="text-sm text-muted-foreground">{footer}</div>
            ) : null}
          </div>
        </main>
      </div>
    </div>
  );
}