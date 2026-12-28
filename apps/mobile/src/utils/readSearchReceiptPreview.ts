import { searchEntityId } from './scopedTravelSearch';
import { serverCurrencyExponent } from './bookingSnapshotMoney';
import { exactMinorV1 } from './money/exactExpenseV1';
type Row = Record<string, unknown>;
const record = (x: unknown): Row | null =>
  x && typeof x === 'object' && !Array.isArray(x) ? (x as Row) : null;
const data = (x: unknown) => {
  const r = record(x);
  return r?.success === true ? record(r.data) : null;
};
export type SearchReceiptPreview = {
  title: string;
  status: string;
  total: string;
  date: string;
};
export async function readSearchReceiptPreview(
  api: {
    trip(id: string): Promise<unknown>;
    receipt(id: string): Promise<unknown>;
  },
  userId: string,
  tripId: string,
  receiptId: string,
  current: () => boolean,
): Promise<SearchReceiptPreview | null> {
  if (!current() || ![userId, tripId, receiptId].every(searchEntityId))
    return null;
  try {
    const trip = record(data(await api.trip(tripId))?.trip);
    if (
      !current() ||
      !trip ||
      trip._id !== tripId ||
      !Array.isArray(trip.members)
    )
      return null;
    const members = trip.members.map(record).filter(m => m?.userId === userId),
      m = members[0];
    if (
      members.length !== 1 ||
      !m ||
      (m.isActive !== true && m.isActive !== undefined) ||
      !['owner', 'admin', 'organizer', 'editor', 'member'].includes(
        String(m.role),
      )
    )
      return null;
    const receipt = record(data(await api.receipt(receiptId))?.receipt);
    if (
      !current() ||
      !receipt ||
      receipt.receiptId !== receiptId ||
      receipt.tripId !== tripId ||
      receipt.userId !== userId
    )
      return null;
    const ocr = record(receipt.ocrData),
      currency = ocr?.currency,
      decimals = serverCurrencyExponent(currency),
      amount =
        typeof ocr?.totalAmount === 'number' && decimals !== null
          ? exactMinorV1(ocr.totalAmount, decimals)
          : null;
    const total =
      typeof currency === 'string' && decimals !== null && amount !== null
        ? `${currency} ${(amount / 10 ** decimals).toFixed(decimals)}`
        : 'Unverified amount';
    const rawDate = typeof ocr?.date === 'string' ? ocr.date.slice(0, 10) : '',
      date =
        /^\d{4}-\d{2}-\d{2}$/.test(rawDate) &&
        Number.isFinite(Date.parse(rawDate)) &&
        new Date(rawDate).toISOString().slice(0, 10) === rawDate
          ? rawDate
          : 'Date unavailable';
    const status = [
      'UPLOADED',
      'PROCESSING',
      'COMPLETED',
      'FAILED',
      'REVIEWED',
    ].includes(String(receipt.status))
      ? String(receipt.status)
      : 'Status unavailable';
    return {
      title:
        typeof ocr?.merchantName === 'string'
          ? ocr.merchantName.trim().slice(0, 120) || 'Receipt'
          : 'Receipt',
      status,
      total,
      date,
    };
  } catch {
    return null;
  }
}
