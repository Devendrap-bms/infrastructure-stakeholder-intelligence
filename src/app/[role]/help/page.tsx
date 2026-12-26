import { HelpView } from "@/components/views/help-view";

export default async function RoleHelpPage({
  params,
}: {
  params: Promise<{ role: string }>;
}) {
  const { role } = await params;
  return <HelpView browseHref={`/${role}/projects`} />;
}