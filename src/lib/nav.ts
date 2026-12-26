import {
  BarChart3,
  Bell,
  Building2,
  ClipboardCheck,
  Compass,
  FileText,
  FolderKanban,
  History,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  type LucideIcon,
  MessageCircleQuestion,
  MessageSquare,
  ScrollText,
  Settings,
  ShieldAlert,
  Tags,
  Trophy,
  User,
  UserCog,
  Users2,
} from "lucide-react";

export type AppRole =
  | "admin"
  | "department_admin"
  | "project_manager"
  | "analyst"
  | "citizen";

export const OFFICIAL_ROLES: AppRole[] = [
  "admin",
  "department_admin",
  "project_manager",
  "analyst",
];

export type NavItem = {
  name: string;
  href: string;
  icon: LucideIcon;
  /** Roles that see this link. Omitted means every role the group is shown to. */
  roles?: AppRole[];
};

export type NavGroup = {
  label?: string;
  items: NavItem[];
};

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Administrator",
  department_admin: "Department admin",
  project_manager: "Project manager",
  analyst: "Analyst",
  citizen: "Citizen",
};

/** URL prefix for each role. Pages for a role live under /<slug>/... */
export const ROLE_SLUGS: Record<AppRole, string> = {
  admin: "admin",
  department_admin: "department-admin",
  project_manager: "project-manager",
  analyst: "analyst",
  citizen: "citizen",
};

export function homePathForRole(role: string | null | undefined): string {
  const known = roleForSlug(role ? ROLE_SLUGS[role as AppRole] : null);
  return known ? `/${ROLE_SLUGS[known]}/dashboard` : "/";
}

const SLUG_TO_ROLE: Record<string, AppRole> = Object.fromEntries(
  (Object.entries(ROLE_SLUGS) as [AppRole, string][]).map(([role, slug]) => [
    slug,
    role,
  ]),
);

export function roleForSlug(slug: string | null | undefined): AppRole | null {
  return slug ? (SLUG_TO_ROLE[slug] ?? null) : null;
}

/** Slugs of the roles whose pages live under /<slug>/... */
export const OFFICIAL_SLUGS = OFFICIAL_ROLES.map((role) => ROLE_SLUGS[role]);

// Link visibility only. Convex remains the authority on what each role may do.
function officialGroups(role: AppRole): NavGroup[] {
  const base = `/${ROLE_SLUGS[role]}`;
  const at = (path: string) => `${base}${path}`;
  const dashboard: NavGroup = {
    items: [
      { name: "Dashboard", href: at("/dashboard"), icon: LayoutDashboard },
    ],
  };
  switch (role) {
    case "project_manager":
      return [
        dashboard,
        {
          label: "Projects",
          items: [
            { name: "My projects", href: at("/projects"), icon: FolderKanban },
            { name: "New project", href: at("/projects/new"), icon: FileText },
          ],
        },
        {
          label: "Listen and analyse",
          items: [
            { name: "Feedback", href: at("/feedback"), icon: MessageSquare },
            { name: "Risk analysis", href: at("/risk"), icon: ShieldAlert },
            {
              name: "Risk & Project Prioritisation",
              href: at("/prioritization"),
              icon: Trophy,
            },
          ],
        },
      ];
    case "department_admin":
      return [
        dashboard,
        {
          label: "Department",
          items: [
            {
              name: "Department projects",
              href: at("/projects"),
              icon: FolderKanban,
            },
            { name: "Assignments", href: at("/assignments"), icon: UserCog },
            {
              name: "Feedback overview",
              href: at("/feedback"),
              icon: MessageSquare,
            },
            { name: "Risk analysis", href: at("/risk"), icon: ShieldAlert },
            {
              name: "Risk & Project Prioritisation",
              href: at("/prioritization"),
              icon: Trophy,
            },
            { name: "Reports", href: at("/reports"), icon: BarChart3 },
          ],
        },
      ];
    case "analyst":
      return [
        dashboard,
        {
          label: "Review",
          items: [
            {
              name: "Feedback review",
              href: at("/feedback"),
              icon: MessageSquare,
            },
            {
              name: "Classification review",
              href: at("/classification"),
              icon: Tags,
            },
            {
              name: "Evidence review",
              href: at("/evidence"),
              icon: ClipboardCheck,
            },
          ],
        },
        {
          label: "Analyse",
          items: [
            { name: "Risk analysis", href: at("/risk"), icon: ShieldAlert },
            {
              name: "Historical evidence",
              href: at("/historical"),
              icon: History,
            },
            {
              name: "Risk & Project Prioritisation",
              href: at("/prioritization"),
              icon: Trophy,
            },
            { name: "Projects", href: at("/projects"), icon: FolderKanban },
          ],
        },
      ];
    default:
      return [
        dashboard,
        {
          label: "Manage",
          items: [
            { name: "Users and roles", href: at("/users"), icon: Users2 },
            { name: "Departments", href: at("/departments"), icon: Building2 },
            {
              name: "Project oversight",
              href: at("/projects"),
              icon: FolderKanban,
            },
            {
              name: "Risk & Project Prioritisation",
              href: at("/prioritization"),
              icon: Trophy,
            },
          ],
        },
        {
          label: "Platform",
          items: [
            { name: "Audit logs", href: at("/audit"), icon: ScrollText },
            {
              name: "Password resets",
              href: at("/password-resets"),
              icon: KeyRound,
            },
            {
              name: "Platform settings",
              href: at("/platform"),
              icon: Settings,
            },
          ],
        },
      ];
  }
}

const CITIZEN_GROUPS: NavGroup[] = [
  {
    items: [
      { name: "Dashboard", href: "/citizen/dashboard", icon: LayoutDashboard },
    ],
  },
  {
    label: "Participate",
    items: [
      { name: "Explore projects", href: "/citizen/explore", icon: Compass },
      { name: "My feedback", href: "/citizen/feedback", icon: MessageSquare },
      {
        name: "My questions",
        href: "/citizen/questions",
        icon: MessageCircleQuestion,
      },
    ],
  },
];

function accountGroup(prefix: string): NavGroup {
  return {
    label: "Account",
    items: [
      { name: "Notifications", href: `${prefix}/notifications`, icon: Bell },
      { name: "Profile", href: `${prefix}/profile`, icon: User },
      { name: "Settings", href: `${prefix}/settings`, icon: Settings },
      { name: "Help and support", href: `${prefix}/help`, icon: LifeBuoy },
    ],
  };
}

const CITIZEN_ACCOUNT_GROUP = accountGroup("/citizen");

export function groupsForRole(role: AppRole | null | undefined): NavGroup[] {
  if (!role) return [];
  const base = role === "citizen" ? CITIZEN_GROUPS : officialGroups(role);
  const filtered = base
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.roles || item.roles.includes(role),
      ),
    }))
    .filter((group) => group.items.length > 0);
  return [
    ...filtered,
    role === "citizen"
      ? CITIZEN_ACCOUNT_GROUP
      : accountGroup(`/${ROLE_SLUGS[role]}`),
  ];
}

const EXACT_MATCH = new Set<string>();

export function isActivePath(pathname: string, href: string): boolean {
  if (EXACT_MATCH.has(href)) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function pageTitleFor(pathname: string): string {
  const all = [
    ...OFFICIAL_ROLES.flatMap((role) => [
      ...officialGroups(role),
      accountGroup(`/${ROLE_SLUGS[role]}`),
    ]),
    ...CITIZEN_GROUPS,
    CITIZEN_ACCOUNT_GROUP,
  ];
  let best: { name: string; length: number } | null = null;
  for (const group of all) {
    for (const item of group.items) {
      if (
        isActivePath(pathname, item.href) &&
        (!best || item.href.length > best.length)
      ) {
        best = { name: item.name, length: item.href.length };
      }
    }
  }
  return best?.name ?? "Infrastructure Intelligence";
}