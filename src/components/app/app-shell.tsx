"use client";

import { useQuery } from "convex/react";
import { Bell, LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { AuthGate, HAD_SESSION_KEY } from "@/components/app/auth-gate";
import { BrandLockup } from "@/components/app/brand";
import { useLanguage } from "@/components/app/language-provider";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { useAuthClient } from "@/hooks/use-auth-client";
import { api } from "@/lib/convex-client";
import { isAppLanguage } from "@/lib/domain";
import {
  type AppRole,
  groupsForRole,
  isActivePath,
  pageTitleFor,
  ROLE_LABELS,
} from "@/lib/nav";
import { useAreaBase } from "@/lib/use-area-base";
import { cn } from "@/lib/utils";

function NotificationBell() {
  const base = useAreaBase();
  const unread = useQuery(api.notifications.getUnreadNotificationCount, {});
  const count = unread ?? 0;
  return (
    <Link
      href={`${base}/notifications`}
      aria-label={
        count > 0 ? `Notifications, ${count} unread` : "Notifications"
      }
      className={cn(
        buttonVariants({ variant: "ghost", size: "icon" }),
        "relative",
      )}
    >
      <Bell className="h-4 w-4" aria-hidden />
      {count > 0 ? (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}

function ShellFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { signOut } = useAuthClient();
  const { setLanguage } = useLanguage();
  const currentUser = useQuery(api.auth.getUserWithRole, {});

  const role = (currentUser?.role ?? null) as AppRole | null;
  const preferred = currentUser?.preferredLanguage;

  // The saved language preference drives the page language (fonts, line height).
  useEffect(() => {
    if (isAppLanguage(preferred)) setLanguage(preferred);
  }, [preferred, setLanguage]);

  async function handleSignOut() {
    try {
      window.sessionStorage.removeItem(HAD_SESSION_KEY);
    } catch {
      // Ignore storage errors.
    }
    await signOut();
    router.push("/");
  }

  const groups = groupsForRole(role);
  const displayName =
    currentUser?.name || currentUser?.email?.split("@")[0] || "";

  return (
    <SidebarProvider>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <Sidebar>
        <SidebarHeader className="border-b border-sidebar-border p-4">
          <Link
            href="/"
            aria-label="Infrastructure Stakeholder Intelligence home"
          >
            <BrandLockup />
          </Link>
        </SidebarHeader>

        <SidebarContent>
          {groups.map((group) => (
            <SidebarGroup key={group.label ?? "overview"}>
              {group.label ? (
                <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
              ) : null}
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.items.map((item) => (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        isActive={isActivePath(pathname, item.href)}
                        render={<Link href={item.href} />}
                      >
                        <item.icon aria-hidden />
                        <span>{item.name}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{displayName}</p>
              <p className="truncate text-xs text-muted-foreground">
                {role ? ROLE_LABELS[role] : ""}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleSignOut}
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <SidebarInset>
        <div className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur">
          <SidebarTrigger aria-label="Toggle navigation" />
          <p className="font-heading text-base font-semibold">
            {pageTitleFor(pathname)}
          </p>
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <ThemeToggle />
          </div>
        </div>
        <main id="main" className="flex-1 p-4 md:p-6">
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}

/**
 * Signed-in layout: runs the session, status, profile and role checks first,
 * then shows role-specific navigation around the page.
 */
export function AppShell({
  children,
  allow,
}: {
  children: ReactNode;
  allow?: AppRole[];
}) {
  return (
    <AuthGate allow={allow}>
      <ShellFrame>{children}</ShellFrame>
    </AuthGate>
  );
}