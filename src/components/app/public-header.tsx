"use client";

import { useConvexAuth, useQuery } from "convex/react";
import { Menu } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandLockup } from "@/components/app/brand";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/convex-client";
import { homePathForRole } from "@/lib/nav";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/explore", label: "Projects" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#faq", label: "FAQ" },
  { href: "/help", label: "Help" },
  { href: "/contact", label: "Contact us" },
];

export function PublicHeader() {
  const router = useRouter();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const status = useQuery(api.users.getRegistrationStatus, {});
  const signedIn = !isLoading && isAuthenticated && !!status?.authenticated;
  const isCitizen = signedIn && status?.role === "citizen";
  // Signed-in citizens use the same pages inside their own area
  const links = LINKS.map((link) =>
    isCitizen && (link.href === "/explore" || link.href === "/help")
      ? { ...link, href: `/citizen${link.href}` }
      : link,
  );

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
        <Link
          href="/"
          aria-label="Infrastructure Stakeholder Intelligence home"
        >
          <BrandLockup />
        </Link>
        <nav
          aria-label="Main"
          className="ml-6 hidden items-center gap-1 md:flex"
        >
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          {signedIn ? (
            <Link
              href={homePathForRole(status?.role)}
              className={buttonVariants({ variant: "default" })}
            >
              My dashboard
            </Link>
          ) : (
            <>
              <Link
                href="/auth/login"
                className={cn(
                  buttonVariants({ variant: "ghost" }),
                  "hidden sm:inline-flex",
                )}
              >
                Log in
              </Link>
              <Link
                href="/auth/signup"
                className={buttonVariants({ variant: "default" })}
              >
                Sign up
              </Link>
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Open menu"
              className={cn(
                buttonVariants({ variant: "outline", size: "icon" }),
                "md:hidden",
              )}
            >
              <Menu className="h-4 w-4" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {links.map((link) => (
                <DropdownMenuItem
                  key={link.href}
                  onClick={() => router.push(link.href)}
                >
                  {link.label}
                </DropdownMenuItem>
              ))}
              {!signedIn ? (
                <DropdownMenuItem onClick={() => router.push("/auth/login")}>
                  Log in
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="mt-16 border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
        <p>
          Infrastructure Stakeholder Intelligence. Evidence supports officials'
          decisions; it does not make them.
        </p>
        <nav aria-label="Footer" className="flex flex-wrap gap-4">
          <Link href="/explore" className="hover:text-foreground">
            Projects
          </Link>
          <Link href="/help" className="hover:text-foreground">
            Help
          </Link>
          <Link href="/help#privacy" className="hover:text-foreground">
            Privacy
          </Link>
          <Link href="/help#terms" className="hover:text-foreground">
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  );
}

export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <PublicHeader />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}