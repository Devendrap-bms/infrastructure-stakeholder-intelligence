import { redirect } from "next/navigation";

// Feedback now needs a citizen account. The project page explains how to log in.
export default async function PublicFeedbackRedirect({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  redirect(`/explore/${projectId}`);
}