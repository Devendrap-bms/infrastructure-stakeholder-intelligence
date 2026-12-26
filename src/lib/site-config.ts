/**
 * Contact details are set by the deploying organisation. Nothing is invented:
 * when a value is not configured, the UI points people to project pages instead.
 */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "";
export const SUPPORT_PHONE = process.env.NEXT_PUBLIC_SUPPORT_PHONE ?? "";
export const ORGANISATION_NAME =
  process.env.NEXT_PUBLIC_ORGANISATION_NAME ?? "the responsible department";