import { serverCurrencyExponent } from './bookingSnapshotMoney';
import { exactMinorV1 } from './money/exactExpenseV1';
import { isVerifiedSettlementSnapshot } from './settlementState';
import {
  buildReconciliationReportLines,
  parseSpendReconciliation,
  formatReconciliationMinor,
} from './closeoutSpendReconciliation';

const id = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value === value.trim();
const aliases = (value: any): string[] => {
  if (typeof value === 'string') return id(value) ? [value] : [];
  return [
    ...new Set<string>(
      [value?.userId, value?._id, value?.id, value?.firebaseUid].filter(id),
    ),
  ];
};
const label = (value: unknown, otherwise: string): string =>
  typeof value === 'string' && value.trim() ? value : otherwise;
const date = (value: unknown): string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value))
    ? value.slice(0, 10)
    : 'Unavailable';
const esc = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
function minor(value: unknown, exponent: number | null): bigint | null {
  if (typeof value !== 'number' || exponent === null) return null;
  const exact = exactMinorV1(value, exponent);
  return exact === null ? null : BigInt(exact);
}

/** Read only exact backend transfer identities, currency and amounts. Historical
 * member paid/share is separately labeled and never substituted for current debt. */
export function buildTripCompletionReport(
  trip: any,
  settlement: any,
  reconciliation: unknown,
) {
  const currency = trip?.baseCurrency;
  const exponent = serverCurrencyExponent(currency);
  const money = (value: bigint | null, signed = false) =>
    exponent === null
      ? 'Unavailable'
      : formatReconciliationMinor(
          value?.toString() ?? null,
          currency,
          exponent,
          signed,
        );
  const members: any[] = Array.isArray(trip?.members) ? trip.members : [];
  const memberAliases = members.map(aliases),
    flat = memberAliases.flat();
  const validMembers =
    memberAliases.every(row => row.length > 0) &&
    new Set(flat).size === flat.length;
  const find = (value: unknown) => {
    const ids = aliases(value);
    const matches = memberAliases.flatMap((member, index) =>
      ids.length && ids.every(x => member.includes(x)) ? [index] : [],
    );
    return matches.length === 1 ? matches[0] : -1;
  };
  let ready = Boolean(
    id(trip?._id) &&
    exponent !== null &&
    validMembers &&
    isVerifiedSettlementSnapshot(settlement, trip._id) &&
    settlement.localPreview !== true &&
    settlement.baseCurrency === currency &&
    (settlement.totalTransactions === undefined ||
      settlement.totalTransactions === settlement.transactions.length),
  );
  const nets = members.map(() => BigInt(0));
  let confirmed = BigInt(0),
    outstanding = BigInt(0);
  if (ready) {
    for (const tx of settlement.transactions) {
      const from = find(tx.from),
        to = find(tx.to);
      const amount = minor(tx.amountBase, exponent);
      if (
        from < 0 ||
        to < 0 ||
        from === to ||
        amount === null ||
        amount <= BigInt(0) ||
        !['pending', 'initiated', 'disputed', 'confirmed'].includes(tx.status)
      ) {
        ready = false;
        break;
      }
      if (tx.status === 'confirmed') confirmed += amount;
      else {
        outstanding += amount;
        nets[from] -= amount;
        nets[to] += amount;
      }
    }
    if (
      (!settlement.transactions.length && settlement.isFullySettled !== true) ||
      (settlement.isFullySettled === true && outstanding !== BigInt(0)) ||
      (settlement.isFullySettled === false && outstanding === BigInt(0))
    )
      ready = false;
  }
  const status =
    trip.status === 'completed'
      ? 'Trip completion report'
      : 'Trip report (not confirmed completed)';
  const lines = [
    label(trip.title, 'Trip') + ' — ' + status,
    date(trip.startDate) + ' to ' + date(trip.endDate),
    'Base currency: ' + (exponent === null ? 'Unavailable' : currency),
    'Total spent (reported): ' + money(minor(trip.totalSpentBase, exponent)),
    'Budget: ' + money(minor(trip.totalBudget, exponent)),
    'Reported totals are distinct from verified shared spend.',
    '',
    'Shared spend reconciliation',
  ];
  const shared = parseSpendReconciliation(reconciliation);
  lines.push(
    ...buildReconciliationReportLines(
      shared && shared.currency === currency
        ? { status: 'ready', reconciliation: shared }
        : { status: 'unavailable' },
      Array.isArray(trip.stops) ? trip.stops : [],
    ),
  );
  lines.push(
    '',
    'Settlement snapshot',
    'Confirmed transfers recorded: ' + money(ready ? confirmed : null),
    'Outstanding transfers: ' + money(ready ? outstanding : null),
  );
  members.forEach((member, index) => {
    const paid = minor(member.totalPaidBase, exponent),
      share = minor(member.totalOwesBase, exponent);
    const pre = paid !== null && share !== null ? paid - share : null;
    const net = ready ? nets[index] : null;
    const balance =
      net === null
        ? 'Outstanding unavailable'
        : net > BigInt(0)
          ? 'Gets back ' + money(net)
          : net < BigInt(0)
            ? 'Owes ' + money(-net)
            : 'Settled (snapshot)';
    lines.push(
      label(member.displayName, 'Traveler') +
        ': ' +
        balance +
        ' | Paid: ' +
        money(paid) +
        ' | Expense share: ' +
        money(share) +
        ' | Net before settlements: ' +
        money(pre, true),
    );
  });
  lines.push(
    '',
    'This aggregate report excludes receipt documents, private expense rows, notes, and personal identifiers.',
    'Generated with Wakeru',
  );
  // No third-party fonts, avatars, network resources, scripts or unescaped values:
  // the exported document is entirely self-contained.
  const html =
    '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wakeru Trip Report</title><style>body{font:16px system-ui,sans-serif;color:#0f172a;padding:28px}h1{font-size:24px;color:#087f70}p{line-height:1.5;border-bottom:1px solid #e2e8f0;padding:4px 0}.gap{border:0}</style></head><body><h1>' +
    esc(lines[0]) +
    '</h1>' +
    lines
      .slice(1)
      .map(line => (line ? '<p>' + esc(line) + '</p>' : '<p class="gap"></p>'))
      .join('') +
    '</body></html>';
  return { text: lines.join('\n'), html };
}
