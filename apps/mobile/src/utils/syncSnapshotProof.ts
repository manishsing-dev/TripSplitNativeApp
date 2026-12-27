import type {
  LocalExpense,
  LocalSplit,
  LocalTrip,
  LocalTripMember,
} from '../db/database.interface';
import { getSyncAccountId } from '../db/sessionEpoch';
import { serverCurrencyExponent } from './bookingSnapshotMoney';
import { expenseCurrencyExponent } from './expenseFxReview';
import { exactMinorV1 } from './money/exactExpenseV1';

const id = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.trim() === value;
const string = (value: unknown): value is string => typeof value === 'string';
const timestamp = (value: unknown): value is string =>
  string(value) && value.length > 0 && Number.isFinite(Date.parse(value));
const row = (value: unknown): Record<string, any> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : null;
const stableId = (value: Record<string, any>) =>
  id(value._id || value.id) &&
  (value._id == null || value.id == null || value._id === value.id)
    ? value._id || value.id
    : null;
const exactMinor = (value: unknown, currency: unknown): number | null => {
  const exponent = serverCurrencyExponent(currency);
  // A known server denomination is not enough if the installed native money
  // mapper would read it using a different local exponent.
  if (
    exponent === null ||
    exponent !== expenseCurrencyExponent(currency) ||
    typeof value !== 'number'
  )
    return null;
  return exactMinorV1(value, exponent);
};
export function currentSyncMemberIds(): ReadonlySet<string> {
  const owner = getSyncAccountId();
  const ids = new Set<string>();
  if (!id(owner)) return ids;
  ids.add(owner);
  // Add only aliases from the currently bound authenticated profile, never
  // a display name or independently cached identity.
  try {
    const auth = (
      require('../stores/auth.store') as typeof import('../stores/auth.store')
    ).useAuthStore.getState();
    const user = auth.user as any;
    if (
      auth.isAuthenticated &&
      user &&
      (user._id === owner || user.id === owner)
    )
      for (const alias of [user._id, user.id, user.firebaseUid])
        if (id(alias)) ids.add(alias);
  } catch {}
  return ids;
}
export type VerifiedTripSnapshot = {
  trip: LocalTrip;
  members: LocalTripMember[];
};
export type VerifiedExpenseSnapshot = {
  expense: LocalExpense;
  splits: LocalSplit[];
};

export function verifiedTripSnapshot(
  raw: unknown,
  accountIds: ReadonlySet<string>,
): VerifiedTripSnapshot | null {
  const t = row(raw);
  if (!t) return null;
  const tripId = stableId(t);
  const totalSpentMinor = exactMinor(t.totalSpentBase, t.baseCurrency);
  // Null/omitted trip budget is explicitly unbudgeted in the server schema.
  const totalBudgetMinor =
    t.totalBudget == null ? 0 : exactMinor(t.totalBudget, t.baseCurrency);
  if (
    !tripId ||
    !accountIds.size ||
    !string(t.title) ||
    !t.title.trim() ||
    !['planning', 'active', 'completed', 'archived'].includes(t.status) ||
    !timestamp(t.startDate) ||
    !timestamp(t.endDate) ||
    !timestamp(t.updatedAt) ||
    totalSpentMinor === null ||
    totalBudgetMinor === null ||
    !Array.isArray(t.members) ||
    !Number.isSafeInteger(t.memberCount) ||
    t.memberCount !== t.members.length ||
    t.members.length === 0
  )
    return null;
  const seen = new Set<string>();
  const members: LocalTripMember[] = [];
  for (const rawMember of t.members) {
    const m = row(rawMember);
    if (
      !m ||
      !id(m.userId) ||
      seen.has(m.userId) ||
      !string(m.displayName) ||
      !['owner', 'admin', 'member', 'viewer'].includes(m.role) ||
      typeof m.isActive !== 'boolean' ||
      (m.photoURL != null && !string(m.photoURL))
    )
      return null;
    const paid = exactMinor(m.totalPaidBase, t.baseCurrency);
    const owes = exactMinor(m.totalOwesBase, t.baseCurrency);
    if (paid === null || owes === null) return null;
    seen.add(m.userId);
    members.push({
      tripId,
      userId: m.userId,
      displayName: m.displayName,
      photoURL: m.photoURL ?? undefined,
      role: m.role,
      isActive: m.isActive,
      totalPaidMinor: paid,
      totalOwesMinor: owes,
    });
  }
  if (!members.some(m => m.isActive && accountIds.has(m.userId))) return null;
  return {
    trip: {
      id: tripId,
      title: t.title,
      description: t.description,
      coverImage: t.coverImage,
      startDate: t.startDate,
      endDate: t.endDate,
      status: t.status,
      baseCurrency: t.baseCurrency,
      totalBudgetMinor,
      totalSpentMinor,
      syncStatus: 'SYNCED',
      updatedAt: t.updatedAt,
      rawJson: JSON.stringify(t),
    },
    members,
  };
}

const weights = (value: unknown, low: number, high = Number.MAX_SAFE_INTEGER) =>
  value == null ||
  (typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= low &&
    value <= high);
export function verifiedExpenseSnapshot(
  raw: unknown,
): VerifiedExpenseSnapshot | null {
  const e = row(raw);
  if (!e) return null;
  const expenseId = stableId(e);
  const amountMinor = exactMinor(e.amountLocal, e.localCurrency);
  const amountBaseMinor = exactMinor(e.amountBase, e.baseCurrency);
  if (
    !expenseId ||
    !id(e.tripId) ||
    !id(e.stopId) ||
    !string(e.title) ||
    !id(e.category) ||
    !id(e.paidBy) ||
    !string(e.paidByName) ||
    !['equal', 'percentage', 'exact', 'shares', 'personal'].includes(
      e.splitMethod,
    ) ||
    !timestamp(e.date) ||
    !timestamp(e.createdAt) ||
    !timestamp(e.updatedAt) ||
    typeof e.exchangeRateUsed !== 'number' ||
    !Number.isFinite(e.exchangeRateUsed) ||
    e.exchangeRateUsed <= 0 ||
    typeof e.isSettled !== 'boolean' ||
    typeof e.isArchived !== 'boolean' ||
    amountMinor === null ||
    amountBaseMinor === null ||
    !Array.isArray(e.splits)
  )
    return null;
  const seen = new Set<string>();
  const splits: LocalSplit[] = [];
  let totalLocal = 0n,
    totalBase = 0n;
  for (const rawSplit of e.splits) {
    const s = row(rawSplit);
    if (
      !s ||
      !id(s.userId) ||
      seen.has(s.userId) ||
      !string(s.displayName) ||
      typeof s.isPaid !== 'boolean' ||
      !weights(s.percentage, 0, 100) ||
      !weights(s.shares, Number.MIN_VALUE)
    )
      return null;
    const local = exactMinor(s.amountLocal, e.localCurrency),
      base = exactMinor(s.amountBase, e.baseCurrency);
    if (local === null || base === null) return null;
    seen.add(s.userId);
    totalLocal += BigInt(local);
    totalBase += BigInt(base);
    // Server split DTO has no split row ID. This is strictly a stable local
    // key, not a fabricated server identity or payment reference.
    splits.push({
      id: `server_split:${encodeURIComponent(expenseId)}:${encodeURIComponent(s.userId)}`,
      expenseId,
      userId: s.userId,
      displayName: s.displayName,
      amountMinor: local,
      amountBaseMinor: base,
      percentage: s.percentage ?? undefined,
      shares: s.shares ?? undefined,
      isPaid: s.isPaid,
    });
  }
  if (
    totalLocal !== BigInt(amountMinor) ||
    totalBase !== BigInt(amountBaseMinor)
  )
    return null;
  if (
    e.splitMethod === 'personal' &&
    splits.length > 0 &&
    (splits.length !== 1 || splits[0].userId !== e.paidBy || !splits[0].isPaid)
  )
    return null;
  return {
    expense: {
      id: expenseId,
      clientOperationId: id(e.clientOperationId)
        ? e.clientOperationId
        : `srv_${expenseId}`,
      tripId: e.tripId,
      stopId: e.stopId,
      title: e.title,
      category: e.category,
      amountMinor,
      currency: e.localCurrency,
      amountBaseMinor,
      baseCurrency: e.baseCurrency,
      exchangeRateUsed: e.exchangeRateUsed,
      paidBy: e.paidBy,
      paidByName: e.paidByName,
      splitMethod: e.splitMethod,
      date: e.date,
      notes: string(e.notes) ? e.notes : '',
      latitude: e.location?.latitude ?? null,
      longitude: e.location?.longitude ?? null,
      locationJson: e.location ? JSON.stringify(e.location) : undefined,
      tagsJson: e.tags ? JSON.stringify(e.tags) : undefined,
      receiptImagesJson:
        Array.isArray(e.receiptImages) && e.receiptImages.every(string)
          ? JSON.stringify(e.receiptImages)
          : undefined,
      isSettled: e.isSettled,
      isArchived: e.isArchived,
      syncStatus: 'SYNCED',
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
      rawJson: JSON.stringify(e),
    },
    splits,
  };
}
