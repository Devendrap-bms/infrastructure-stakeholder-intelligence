"use client";

import { useParams } from "next/navigation";
import {type AppRole, ROLE_SLUGS , roleForSlug} from "./nav";

/** The official role of the current /[role]/... area, and the URL prefix for its links. */
export function useOfficialRole(): { role: AppRole; base: string } {
  const params = useParams<{ role: string }>();
  const role = roleForSlug(params.role) ?? "project_manager";
  return { role, base: `/${ROLE_SLUGS[role]}` };
}