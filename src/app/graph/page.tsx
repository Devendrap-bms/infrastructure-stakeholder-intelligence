"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQuery } from "convex/react";
import { api } from "@/lib/convex-client";
import { useRouter } from "next/navigation";
import {
  FolderKanban,
  FileText,
  Plus,
  ExternalLink,
  CheckCircle,
  XCircle,
  RefreshCw,
  AlertTriangle,
  Users,
  TrendingUp,
  MapPin,
  Network,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

const ENTITY_TYPES = [
  { value: "activity", label: "Activity", icon: "⚡" },
  { value: "stakeholder", label: "Stakeholder", icon: "👥" },
  { value: "location", label: "Location", icon: "📍" },
  { value: "receptor", label: "Receptor", icon: "🎯" },
  { value: "infrastructure_type", label: "Infrastructure Type", icon: "🏗️" },
  { value: "impact", label: "Impact", icon: "📉" },
  { value: "mitigation", label: "Mitigation", icon: "✅" },
];

const RELATIONSHIP_TYPES = [
  { value: "HAS_ACTIVITY", label: "Has Activity" },
  { value: "LOCATED_IN", label: "Located In" },
  { value: "AFFECTS", label: "Affects" },
  { value: "MAY_IMPACT", label: "May Impact" },
  { value: "SUPPORTED_BY", label: "Supported By" },
  { value: "RELATED_TO", label: "Related To" },
  { value: "ADDRESSES", label: "Addresses" },
];

function formatDate(timestamp: number | undefined): string {
  if (!timestamp) return "Unknown";
  return new Date(timestamp).toLocaleDateString();
}

function StatCard({ title, value, icon }: { title: string; value: number; icon: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <div className="text-primary">{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold text-card-foreground">{value}</div>
      </CardContent>
    </Card>
  );
}

function EntityCard({ entity, onClick }: { entity: any; onClick: () => void }) {
  const EntityIcon = ENTITY_TYPES.find(e => e.value === entity.entityType)?.icon || "📦";

  return (
    <Card onClick={onClick} className="cursor-pointer hover:shadow-md transition-shadow">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <span className="text-xl">{EntityIcon}</span>
          {entity.name}
        </CardTitle>
        <CardDescription className="text-xs">
          <Badge variant="outline" className="text-xs capitalize">
            {entity.entityType?.replace("_", " ")}
          </Badge>
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="text-xs text-muted-foreground">
          {entity.description?.slice(0, 100)}
        </div>
      </CardContent>
    </Card>
  );
}

export default function GraphPage() {
  const router = useRouter();

  // Get user's projects
  const projects = useQuery(api.projects.listProjects);

  if (!projects) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold">Knowledge Graph</h1>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      </div>
    );
  }

  const projectList = Array.isArray(projects) ? projects.filter(Boolean) : [];

  // Collect entities from all projects
  const allEntities: any[] = [];

  for (const project of projectList) {
    const projectEntities = useQuery(
      api.graph.listProjectEntities,
      project ? { projectId: project._id } : { projectId: "" as any }
    );

    if (projectEntities) {
      for (const entity of projectEntities) {
        const existing = allEntities.find((item: any) => item._id === entity._id);
        if (!existing) {
          allEntities.push(entity);
        }
      }
    }
  }

  // Collect relationships from entity queries
  const allRelationships: any[] = [];

  for (const project of projectList) {
    // Get entities with relationships
    for (const entity of allEntities.filter(e => e.projectId === project._id)) {
      if (!entity._id) continue;

      const entityRels = useQuery(
        api.graph.getEntityRelationships,
        { entityId: entity._id }
      );

      if (entityRels && Array.isArray(entityRels)) {
        for (const rel of entityRels) {
          const existing = allRelationships.find((item: any) => item._id === rel._id);
          if (!existing) {
            allRelationships.push(rel);
          }
        }
      }
    }
  }

  const entityCountByType = ENTITY_TYPES.reduce((acc, t) => {
    acc[t.value] = allEntities.filter(e => e.entityType === t.value).length;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Knowledge Graph</h1>
        <Button variant="outline" onClick={() => router.push("/dashboard")}>
          Dashboard
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        <StatCard
          title="Total Entities"
          value={allEntities.length}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          title="Total Relationships"
          value={allRelationships.length}
          icon={<Network className="h-4 w-4" />}
        />
        <StatCard
          title="Stakeholders"
          value={entityCountByType.stakeholder || 0}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          title="Locations"
          value={entityCountByType.location || 0}
          icon={<MapPin className="h-4 w-4" />}
        />
        <StatCard
          title="Projects"
          value={projectList.length}
          icon={<FolderKanban className="h-4 w-4" />}
        />
      </div>

      {allEntities.length === 0 ? (
        <div className="text-center py-12">
          <Network className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <p className="text-muted-foreground mb-2">No entities in the knowledge graph yet</p>
          <p className="text-sm text-muted-foreground">
            Entities are extracted from documents and citizen feedback through the ML service.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {allEntities.slice(0, 12).map((entity) => (
            <EntityCard
              key={entity._id}
              entity={entity}
              onClick={() => router.push(`/graph/${entity._id}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}