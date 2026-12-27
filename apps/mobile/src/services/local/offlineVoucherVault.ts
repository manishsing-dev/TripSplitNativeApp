import { isCancelledBookingStatus } from '../../utils/bookingCancellationReview';
import { redactUnprovisionedVoucher } from '../../utils/unprovisionedVoucherPrivacy';
import { MMKVStorage } from '../../core/storage/MMKVStorage';
import { getSessionEpoch, getSyncAccountId } from '../../db/sessionEpoch';
import type {
  BookingRequest,
  FulfillmentPayload,
  Reservation,
} from '../../types/local.types';

export interface CachedReservation extends Reservation {
  _isOfflineCached?: boolean;
  _cachedAt?: string;
  fulfillmentPayload?: FulfillmentPayload | null;
  businessCategory?: string;
  guestCount?: number;
  unitsCount?: number;
  travelerHash?: string;
  checkInDate?: string;
  checkOutDate?: string;
}

export interface CachedBookingRequest extends BookingRequest {
  _isOfflineCached?: boolean;
  _cachedAt?: string;
}

// Legacy unscoped entries may have another owner's credentials. Never adopt,
// read, migrate or delete them. Only authenticated canonical account bindings
// can open the v2 namespace, and asynchronous callers pass their captured epoch.
const SCOPE = 'voucher_vault_v2:';
const validId = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.trim() === v;
const idKey = (v: string) => encodeURIComponent(v);
const refKey = (v: string) => idKey(v.toUpperCase());

function namespace(epoch = getSessionEpoch()) {
  const owner = getSyncAccountId();
  return owner && epoch === getSessionEpoch()
    ? SCOPE + idKey(owner) + ':'
    : null;
}
function aliases(...values: unknown[]): string[] {
  return [...new Set(values.filter(validId).map(v => v.toUpperCase()))];
}
function reservationAliases(v: Partial<Reservation>) {
  return aliases(v.id, v.bookingRequestId, v.bookingReference);
}
function bookingAliases(v: Partial<BookingRequest>) {
  return aliases(
    v.id,
    v.bookingReference,
    v.reservation?.id,
    v.reservation?.bookingReference,
  );
}
function validReservation(v: unknown): v is CachedReservation {
  if (!v || typeof v !== 'object') return false;
  const row = v as CachedReservation;
  return (
    validId(row.id) &&
    validId(row.bookingRequestId) &&
    ['CONFIRMED', 'COMPLETED', 'CANCELLED'].includes(
      String(row.status).toUpperCase(),
    )
  );
}
function validBooking(v: unknown): v is CachedBookingRequest {
  return Boolean(
    v && typeof v === 'object' && validId((v as BookingRequest).id),
  );
}
function blocked(ns: string, kind: 'booking' | 'voucher', keys: string[]) {
  return keys.some(
    k => MMKVStorage.getString(ns + 'denied:' + kind + ':' + idKey(k)) === '1',
  );
}
function setBlocked(
  ns: string,
  kind: 'booking' | 'voucher',
  keys: string[],
  value: boolean,
) {
  for (const k of keys) {
    const key = ns + 'denied:' + kind + ':' + idKey(k);
    if (value) MMKVStorage.setItem(key, '1');
    else MMKVStorage.deleteItem(key);
  }
}

function sameTerminalReservation(
  previous: BookingRequest['reservation'],
  next: BookingRequest['reservation'],
): boolean {
  if (!previous || !next) return !previous && !next;
  return (
    previous.id === next.id &&
    previous.bookingRequestId === next.bookingRequestId &&
    isCancelledBookingStatus(next.status)
  );
}
function terminal(ns: string, keys: string[]): boolean {
  return keys.some(
    k => MMKVStorage.getString(ns + 'cancelled:' + idKey(k)) === '1',
  );
}
function setTerminal(ns: string, keys: string[]) {
  for (const key of keys)
    MMKVStorage.setItem(ns + 'cancelled:' + idKey(key), '1');
}

class OfflineVoucherVault {
  private revision = 0;
  private listeners = new Set<() => void>();
  public subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  public getRevision = () => this.revision;
  private notify() {
    this.revision++;
    this.listeners.forEach(listener => listener());
  }

  /** Only exact authenticated cancellation acknowledgement + readback may
   * install a terminal marker. Historical raw records remain physically intact. */
  public markCancellationConfirmed(
    booking: BookingRequest,
    epoch = getSessionEpoch(),
  ): boolean {
    const ns = namespace(epoch);
    if (
      !ns ||
      !validBooking(booking) ||
      !isCancelledBookingStatus(booking.status) ||
      (booking.reservation &&
        (!validReservation(booking.reservation) ||
          booking.reservation.bookingRequestId !== booking.id ||
          !isCancelledBookingStatus(booking.reservation.status)))
    )
      return false;
    if (!this.saveBookings([booking], epoch)) return false;
    setTerminal(ns, bookingAliases(booking));
    if (booking.reservation)
      setTerminal(ns, reservationAliases(booking.reservation));
    this.notify();
    return true;
  }

  public maskCancelledBooking<T extends BookingRequest>(
    row: T | null | undefined,
  ): T | CachedBookingRequest | null | undefined {
    const ns = namespace();
    if (!row || !ns || !terminal(ns, bookingAliases(row))) return row;
    const cached = this.getBookingDetail(row.id);
    if (!cached || !isCancelledBookingStatus(cached.status)) return null;
    if (
      !isCancelledBookingStatus(row.status) ||
      !sameTerminalReservation(cached.reservation, row.reservation)
    )
      return cached;
    return row;
  }

  public maskCancelledVoucher<T extends Reservation>(
    row: T | null | undefined,
  ): T | CachedReservation | null | undefined {
    const ns = namespace();
    if (!row || !ns || !terminal(ns, reservationAliases(row))) return row;
    const cached = this.getVoucher(row.id);
    if (!cached || !isCancelledBookingStatus(cached.status)) return null;
    return isCancelledBookingStatus(row.status) ? row : cached;
  }

  public isBookingDenied(id?: string): boolean {
    const ns = namespace();
    if (!ns || !validId(id)) return true;
    const row = this.rawBooking(ns, id);
    return blocked(
      ns,
      'booking',
      aliases(id, ...(row ? bookingAliases(row) : [])),
    );
  }
  public isVoucherDenied(id?: string): boolean {
    const ns = namespace();
    if (!ns || !validId(id)) return true;
    const row = this.rawVoucher(ns, id);
    return blocked(
      ns,
      'voucher',
      aliases(id, ...(row ? reservationAliases(row) : [])),
    );
  }
  public isListDenied(): boolean {
    const ns = namespace();
    return !ns || MMKVStorage.getString(ns + 'listDenied') === '1';
  }

  private rawBookings(ns: string): BookingRequest[] {
    const rows = MMKVStorage.getObject<BookingRequest[]>(ns + 'bookings');
    return Array.isArray(rows) ? rows.filter(validBooking) : [];
  }
  private rawVoucher(ns: string, idOrRef: string): CachedReservation | null {
    const direct = MMKVStorage.getObject<CachedReservation>(
      ns + 'reservation:' + idKey(idOrRef),
    );
    const mapped = MMKVStorage.getString(ns + 'reference:' + refKey(idOrRef));
    const row =
      direct ??
      (mapped
        ? MMKVStorage.getObject<CachedReservation>(
            ns + 'reservation:' + idKey(mapped),
          )
        : null);
    return validReservation(row) ? row : null;
  }
  private rawBooking(ns: string, idOrRef: string): CachedBookingRequest | null {
    const direct = MMKVStorage.getObject<CachedBookingRequest>(
      ns + 'booking:' + idKey(idOrRef),
    );
    const fallback = this.rawBookings(ns).find(b =>
      bookingAliases(b).includes(idOrRef.toUpperCase()),
    );
    if (validBooking(direct)) {
      const latest = MMKVStorage.getObject<CachedBookingRequest>(
        ns + 'booking:' + idKey(direct.id),
      );
      if (validBooking(latest))
        return bookingAliases(latest).includes(idOrRef.toUpperCase())
          ? latest
          : null;
    }
    return validBooking(fallback) ? fallback : null;
  }
  private rawIds(ns: string): string[] {
    const ids = MMKVStorage.getObject<string[]>(ns + 'savedIds');
    return Array.isArray(ids) ? ids.filter(validId) : [];
  }

  public getSavedReservationIds(): string[] {
    return this.getAllVouchers().map(v => v.id);
  }

  public isVoucherSaved(idOrRef?: string): boolean {
    return Boolean(this.getVoucher(idOrRef));
  }

  /** Store actual authorized reservation only. No fabricated reference or
   * money fields, no adoption of an old account's response. */
  public saveVoucher(
    reservation: CachedReservation,
    epoch = getSessionEpoch(),
  ): boolean {
    const ns = namespace(epoch);
    if (!ns || !validReservation(reservation)) return false;
    if (terminal(ns, reservationAliases(reservation))) {
      const previous = this.rawVoucher(ns, reservation.bookingRequestId);
      if (
        !previous ||
        previous.id !== reservation.id ||
        !isCancelledBookingStatus(previous.status) ||
        !isCancelledBookingStatus(reservation.status)
      )
        return false;
    }
    const row: CachedReservation = {
      ...redactUnprovisionedVoucher(reservation),
      _isOfflineCached: true,
      _cachedAt: new Date().toISOString(),
    };
    if (String(row.status).toUpperCase() === 'CANCELLED')
      delete row.fulfillmentPayload;
    setBlocked(ns, 'voucher', reservationAliases(row), false);
    MMKVStorage.setObject(ns + 'reservation:' + idKey(row.id), row);
    if (validId(row.bookingReference))
      MMKVStorage.setItem(
        ns + 'reference:' + refKey(row.bookingReference),
        row.id,
      );
    MMKVStorage.setItem(
      ns + 'reference:' + refKey(row.bookingRequestId),
      row.id,
    );
    const ids = this.rawIds(ns);
    if (!ids.includes(row.id))
      MMKVStorage.setObject(ns + 'savedIds', [...ids, row.id]);
    this.notify();
    return true;
  }

  public getVoucher(idOrRef?: string): CachedReservation | null {
    const ns = namespace();
    if (!ns || !validId(idOrRef)) return null;
    const row = this.rawVoucher(ns, idOrRef);
    if (!row || blocked(ns, 'voucher', reservationAliases(row))) return null;
    return { ...redactUnprovisionedVoucher(row), _isOfflineCached: true };
  }

  public getAllVouchers(): CachedReservation[] {
    const ns = namespace();
    if (!ns) return [];
    return this.rawIds(ns)
      .map(id => this.getVoucher(id))
      .filter((v): v is CachedReservation => !!v)
      .sort(
        (a, b) =>
          new Date(b.bookingDate || b.createdAt).getTime() -
          new Date(a.bookingDate || a.createdAt).getTime(),
      );
  }

  /** A single authorized detail updates just that booking. A complete list
   * replaces the list index, not unrelated saved records. */
  public saveBookings(
    bookings: BookingRequest[],
    epoch = getSessionEpoch(),
    replaceList = false,
  ): boolean {
    const ns = namespace(epoch);
    if (!ns || !Array.isArray(bookings) || !bookings.every(validBooking))
      return false;
    const merged = new Map(
      (replaceList ? [] : this.rawBookings(ns)).map(b => [
        b.id,
        redactUnprovisionedVoucher(b),
      ]),
    );
    for (const booking of bookings) {
      const row: CachedBookingRequest = redactUnprovisionedVoucher(booking);
      if (terminal(ns, bookingAliases(row))) {
        const previous = this.rawBooking(ns, row.id);
        if (
          !previous ||
          !isCancelledBookingStatus(row.status) ||
          !sameTerminalReservation(previous.reservation, row.reservation)
        ) {
          if (previous && isCancelledBookingStatus(previous.status))
            merged.set(previous.id, previous);
          continue;
        }
      }
      const actual =
        validReservation(booking.reservation) &&
        booking.reservation.bookingRequestId === booking.id
          ? booking.reservation
          : null;
      // Do not manufacture a voucher from a host's ACCEPTED status or a
      // booking-only payload. Never carry an old reservation into a new read.
      if (actual) {
        const voucher = redactUnprovisionedVoucher(actual);
        row.reservation = voucher;
        this.saveVoucher(voucher, epoch);
      } else {
        const previous = this.rawVoucher(ns, booking.id);
        if (previous)
          setBlocked(ns, 'voucher', reservationAliases(previous), true);
        delete row.reservation;
        delete row.fulfillmentPayload;
      }
      setBlocked(ns, 'booking', bookingAliases(row), false);
      MMKVStorage.setObject(ns + 'booking:' + idKey(row.id), row);
      if (row.reservation)
        MMKVStorage.setObject(ns + 'booking:' + idKey(row.reservation.id), row);
      merged.set(row.id, row);
    }
    MMKVStorage.setObject(ns + 'bookings', [...merged.values()]);
    if (replaceList) MMKVStorage.deleteItem(ns + 'listDenied');
    this.notify();
    return true;
  }

  public getBookings(): CachedBookingRequest[] {
    const ns = namespace();
    if (!ns || MMKVStorage.getString(ns + 'listDenied') === '1') return [];
    return this.rawBookings(ns)
      .map(b => this.getBookingDetail(b.id))
      .filter((b): b is CachedBookingRequest => !!b);
  }

  public getBookingDetail(id?: string): CachedBookingRequest | null {
    const ns = namespace();
    if (!ns || !validId(id)) return null;
    const row = this.rawBooking(ns, id);
    if (!row || blocked(ns, 'booking', bookingAliases(row))) return null;
    if (row.reservation && !this.getVoucher(row.reservation.id)) {
      const {
        reservation: _reservation,
        fulfillmentPayload: _fulfillmentPayload,
        ...withoutDenied
      } = row;
      return {
        ...redactUnprovisionedVoucher(withoutDenied),
        _isOfflineCached: true,
      };
    }
    return { ...redactUnprovisionedVoucher(row), _isOfflineCached: true };
  }

  /** Explicit server denial hides every known alias, without erasing any
   * saved records. Only a fresh authorized exact response clears its marker. */
  public denyBooking(id: string, epoch = getSessionEpoch()): void {
    const ns = namespace(epoch);
    if (!ns || !validId(id)) return;
    const booking = this.rawBooking(ns, id);
    const voucher = this.rawVoucher(ns, id);
    setBlocked(
      ns,
      'booking',
      aliases(
        id,
        ...(booking ? bookingAliases(booking) : []),
        ...(voucher ? reservationAliases(voucher) : []),
      ),
      true,
    );
    if (voucher) setBlocked(ns, 'voucher', reservationAliases(voucher), true);
    this.notify();
  }

  public denyReservation(id: string, epoch = getSessionEpoch()): void {
    const ns = namespace(epoch);
    if (!ns || !validId(id)) return;
    setBlocked(ns, 'voucher', aliases(id), true);
    this.denyBooking(id, epoch);
  }

  public denyBookings(epoch = getSessionEpoch()): void {
    const ns = namespace(epoch);
    if (!ns) return;
    MMKVStorage.setItem(ns + 'listDenied', '1');
    for (const b of this.rawBookings(ns)) this.denyBooking(b.id, epoch);
    for (const id of this.rawIds(ns)) this.denyReservation(id, epoch);
    this.notify();
  }

  public removeVoucher(id: string): void {
    const ns = namespace();
    if (!ns || !validId(id)) return;
    const v = this.rawVoucher(ns, id);
    if (!v) return;
    if (validId(v.bookingReference))
      MMKVStorage.deleteItem(ns + 'reference:' + refKey(v.bookingReference));
    MMKVStorage.deleteItem(ns + 'reference:' + refKey(v.bookingRequestId));
    MMKVStorage.deleteItem(ns + 'reservation:' + idKey(v.id));
    MMKVStorage.setObject(
      ns + 'savedIds',
      this.rawIds(ns).filter(i => i !== v.id),
    );
  }
}

export const offlineVoucherVault = new OfflineVoucherVault();
