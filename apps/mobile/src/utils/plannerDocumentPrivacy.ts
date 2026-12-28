import type { IDocumentDetail } from '../types/travelPlan.types';
import { getSyncAccountAliases } from '../db/sessionEpoch';

// Session aliases come from the current authenticated profile, and reset
// synchronously with account changes. Never infer them from document data.
export const plannerDocumentOwners = getSyncAccountAliases;

export function ownsPlannerDocument(
  doc: IDocumentDetail,
  ids: ReadonlySet<string>,
) {
  return Boolean(
    typeof doc?.ownerUserId === 'string' &&
    doc.ownerUserId &&
    doc.ownerUserId.trim() === doc.ownerUserId &&
    ids.has(doc.ownerUserId),
  );
}

export function filterPlannerDocuments(
  rows: unknown,
  ids: ReadonlySet<string>,
): IDocumentDetail[] {
  if (!Array.isArray(rows) || !ids.size) return [];
  return rows.filter(
    doc =>
      ownsPlannerDocument(doc, ids) ||
      (typeof doc?.ownerUserId === 'string' &&
        doc.ownerUserId &&
        doc.ownerUserId.trim() === doc.ownerUserId &&
        doc.isPrivate === false &&
        (doc.type === 'ticket' || doc.type === 'reservation')),
  );
}
