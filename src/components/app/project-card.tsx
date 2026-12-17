import { Building2, CalendarDays, MapPin } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatDate, placeLine } from "@/lib/domain";
import type { PublicProject } from "@/lib/types";

export function ProjectCard({
  project,
  basePath = "/explore",
}: {
  project: PublicProject;
  basePath?: string;
}) {
  const place =
    placeLine([project.city, project.district, project.state]) ||
    project.location.address;
  return (
    <Link
      href={`${basePath}/${project._id}`}
      className="group flex h-full flex-col gap-3 rounded-md border border-border bg-card p-4 transition-colors hover:border-primary/50 hover:bg-accent/30"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="default">Published</Badge>
        {project.category ? (
          <Badge variant="outline">{project.category}</Badge>
        ) : null}
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="font-heading text-lg font-semibold leading-snug group-hover:text-primary">
          {project.name}
        </h3>
        <p className="line-clamp-3 text-sm text-muted-foreground">
          {project.description}
        </p>
      </div>
      <dl className="mt-auto flex flex-col gap-1.5 pt-2 text-xs text-muted-foreground">
        {place ? (
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <dt className="sr-only">Location</dt>
            <dd>{place}</dd>
          </div>
        ) : null}
        {project.departmentName ? (
          <div className="flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <dt className="sr-only">Department</dt>
            <dd>{project.departmentName}</dd>
          </div>
        ) : null}
        <div className="flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <dt className="sr-only">Published</dt>
          <dd>
            Published {formatDate(project.publishedAt ?? project.updatedAt)}
          </dd>
        </div>
      </dl>
    </Link>
  );
}