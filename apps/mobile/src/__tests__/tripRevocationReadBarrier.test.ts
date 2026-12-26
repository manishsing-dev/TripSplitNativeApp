import { bindSyncAccount, scopedDatabase } from '../db/sessionEpoch';
import { tripRevocationKey } from '../db/tripRevocation';
import type { ILocalDatabase } from '../db/database.interface';

const trip = { id: 'trip-a', title: 'Retained draft' };
const expense = { id: 'expense-a', tripId: trip.id, syncStatus: 'PENDING' };
const otherTrip = { id: 'trip-b', title: 'Allowed' };
const otherExpense = { id: 'expense-b', tripId: otherTrip.id };

function adapter() {
  const metadata = new Map<string, string>();
  return {
    getSyncMetadata: jest.fn(async (key: string) => metadata.get(key) || null),
    setSyncMetadata: jest.fn(async (key: string, value: string) => {
      metadata.set(key, value);
    }),
    getCanonicalTripId: jest.fn(async (id: string) =>
      id === 'old-id' ? trip.id : null,
    ),
    getTrips: jest.fn(async () => [trip, otherTrip]),
    getTripById: jest.fn(async () => trip),
    getTripMembers: jest.fn(async () => [{ tripId: trip.id }]),
    getExpenses: jest.fn(async () => [expense]),
    getExpenseById: jest.fn(async () => expense),
    getExpensesByStop: jest.fn(async () => [expense, otherExpense]),
    getExpenseSplits: jest.fn(async () => [{ expenseId: expense.id }]),
    getSettlement: jest.fn(async () => ({ tripId: trip.id })),
    saveTrip: jest.fn(async () => {}),
    saveExpense: jest.fn(async () => {}),
    saveSettlement: jest.fn(async () => {}),
    getConflictSyncQueue: jest.fn(async () => [
      { entityId: expense.id, status: 'CONFLICT' },
    ]),
  };
}

it('hides retained revoked rows and aliases but not conflict operations or other-account data', async () => {
  const alice = adapter();
  const bob = adapter();
  const db = scopedDatabase(
    name => (name.includes('alice') ? alice : bob) as unknown as ILocalDatabase,
  );
  bindSyncAccount('alice', true);
  expect(await db.getTrips()).toEqual([trip, otherTrip]);
  await db.setSyncMetadata(
    tripRevocationKey(trip.id),
    JSON.stringify({ expenseIds: [expense.id] }),
  );
  expect(await db.getTrips()).toEqual([otherTrip]);
  expect(await db.getExpensesByStop!('stop-a')).toEqual([otherExpense]);
  for (const read of [
    () => db.getTripById(trip.id),
    () => db.getTripById('old-id'),
    () => db.getCanonicalTripId('old-id'),
    () => db.getTripMembers(trip.id),
    () => db.getExpenses(trip.id),
    () => db.getExpenseById(expense.id),
    () => db.getExpenseSplits(expense.id),
    () => db.getSettlement(trip.id),
    () => db.getSyncMetadata('plan_trip-a'),
    () => db.saveTrip(trip),
    () => db.saveExpense(expense as any),
    () => db.saveSettlement({ tripId: trip.id } as any),
  ])
    await expect(read()).rejects.toMatchObject({ statusCode: 403 });
  expect(await db.getConflictSyncQueue()).toEqual([
    { entityId: expense.id, status: 'CONFLICT' },
  ]);
  expect(alice.saveTrip).not.toHaveBeenCalled();
  expect(alice.saveExpense).not.toHaveBeenCalled();
  expect(alice.saveSettlement).not.toHaveBeenCalled();
  bindSyncAccount('bob');
  expect(await db.getTrips()).toEqual([trip, otherTrip]);
  expect(await db.getTripById(trip.id)).toEqual(trip);
  bindSyncAccount('alice');
  expect(await db.getTrips()).toEqual([otherTrip]);
  bindSyncAccount(null);
});

it('rejects a delayed old-account read even when access marker lookup is in flight', async () => {
  const alice = adapter();
  const bob = adapter();
  let resume!: (value: string | null) => void;
  alice.getSyncMetadata.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        resume = resolve;
      }),
  );
  const db = scopedDatabase(
    name => (name.includes('alice') ? alice : bob) as unknown as ILocalDatabase,
  );
  bindSyncAccount('alice', true);
  const old = db.getTripById(trip.id);
  bindSyncAccount('bob');
  resume(null);
  await expect(old).rejects.toThrow('Offline account changed');
  expect(await db.getTripById(trip.id)).toEqual(trip);
  bindSyncAccount(null);
});
