"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type LoginRequiredAction = "feedback" | "question";

const COPY: Record<
  LoginRequiredAction,
  { title: string; description: string; suffix: string }
> = {
  feedback: {
    title: "Log in to share feedback",
    description:
      "You can read everything about this project without an account. To share feedback, log in or create a free citizen account. Officials will see a pseudonym, not your name.",
    suffix: "feedback",
  },
  question: {
    title: "Log in to ask a question",
    description:
      "You can read everything about this project without an account. To ask a question, log in or create a free citizen account.",
    suffix: "qa",
  },
};

/** Shown when someone who is not signed in tries to take part in a project. */
export function LoginRequiredDialog({
  open,
  onOpenChange,
  projectId,
  action,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  action: LoginRequiredAction;
}) {
  const copy = COPY[action];
  // After logging in, people land on the page they were trying to reach
  const next = encodeURIComponent(
    `/citizen/explore/${projectId}/${copy.suffix}`,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <button
            type="button"
            className={buttonVariants({ variant: "ghost" })}
            onClick={() => onOpenChange(false)}
          >
            Keep browsing
          </button>
          <Link
            href={`/auth/signup?next=${next}`}
            className={buttonVariants({ variant: "outline" })}
          >
            Sign up
          </Link>
          <Link href={`/auth/login?next=${next}`} className={buttonVariants()}>
            Log in
          </Link>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}