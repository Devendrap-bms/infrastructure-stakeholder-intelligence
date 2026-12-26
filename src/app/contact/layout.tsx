import type { ReactNode } from "react";
import { PublicShell } from "@/components/app/public-header";

export default function ContactLayout({ children }: { children: ReactNode }) {
  return <PublicShell>{children}</PublicShell>;
}