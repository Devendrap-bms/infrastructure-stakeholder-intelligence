"use client";

import { usePathname } from "next/navigation";

/**
 * Pages shared between areas build their links from this prefix, so a
 * citizen stays under /citizen and officials keep their current URLs.
 */
export function useAreaBase(): string {
  return usePathname().startsWith("/citizen") ? "/citizen" : "";
}