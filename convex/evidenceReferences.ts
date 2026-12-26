import type { Id } from "./_generated/dataModel";

type EvidenceDatabase = {
  normalizeId(tableName: "documents", id: string): Id<"documents"> | null;
  normalizeId(
    tableName: "citizen_feedback",
    id: string,
  ): Id<"citizen_feedback"> | null;
  normalizeId(
    tableName: "historical_evidence",
    id: string,
  ): Id<"historical_evidence"> | null;
};

export type EvidenceReference =
  | { table: "documents"; id: Id<"documents"> }
  | { table: "citizen_feedback"; id: Id<"citizen_feedback"> }
  | { table: "historical_evidence"; id: Id<"historical_evidence"> };

export function normalizeEvidenceReference(
  db: EvidenceDatabase,
  reference: string,
): EvidenceReference | null {
  const documentId = db.normalizeId("documents", reference);
  if (documentId) return { table: "documents", id: documentId };

  const feedbackId = db.normalizeId("citizen_feedback", reference);
  if (feedbackId) return { table: "citizen_feedback", id: feedbackId };

  const historicalId = db.normalizeId("historical_evidence", reference);
  if (historicalId) return { table: "historical_evidence", id: historicalId };

  return null;
}

export function requireEvidenceReference(
  db: EvidenceDatabase,
  reference: string,
): EvidenceReference {
  const normalized = normalizeEvidenceReference(db, reference);
  if (!normalized) throw new Error("Unsupported evidence reference");
  return normalized;
}
