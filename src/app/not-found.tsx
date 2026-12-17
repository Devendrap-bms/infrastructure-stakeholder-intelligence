import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="font-heading text-5xl font-semibold text-primary">404</p>
      <h1 className="font-heading text-2xl font-semibold">Page not found</h1>
      <p className="max-w-[44ch] text-sm text-muted-foreground">
        The page you are looking for does not exist, or you may not have access
        to it.
      </p>
      <Link href="/" className={buttonVariants()}>
        Go to home
      </Link>
    </main>
  );
}