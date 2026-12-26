"use client";

import { usePathname } from "next/navigation";
import { OFFICIAL_SLUGS } from "@/lib/nav";

/**
 * Pages shared between areas build their links from this prefix, so every
 * role stays under its own URL (/citizen, /analyst, /admin, ...).
 */
export function useAreaBase(): string {
  const first = usePathname().split("/")[1] ?? "";
  if (first === "citizen" || OFFICIAL_SLUGS.includes(first)) return `/${first}`;
  return "";
}