const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

// Run the app's real engine, queue and API wrappers. Replace device and transport boundaries.
const source = new Map();
function fixture(realExpenses = false, realConflicts = false) {
  const items = new Map();
  const calls = [];
  const replies = [];
  const db = {
    saveTrip: async () => {},
    applyAuthoritativeTripSnapshot: async (trip, members, guard) => {
      guard?.();
      await db.saveTrip(trip);
      guard?.();
      return 'applied';
    },
    applyAuthoritativeExpenseSnapshot: async (expense, splits, guard) => {
      guard?.();
      await db.saveExpense(expense);
      guard?.();
      return 'applied';
    },
    enqueueSync: async row => {
      const item = {
        ...row,
        id: row.clientOperationId,
        status: 'PENDING',
        retryCount: 0,
      };
      items.set(item.id, item);
      return item;
    },
    resetStaleSyncingOperations: async () => {},
    getConflictSyncQueue: async () =>
      [...items.values()].filter(row => row.status === 'CONFLICT'),
    updateExpense: async () => {},
    getPendingSyncQueue: async () =>
      [...items.values()].filter(row =>
        ['PENDING', 'FAILED'].includes(row.status),
      ),
    updateSyncQueueItem: async (id, patch) =>
      Object.assign(items.get(id), patch),
    removeSyncQueueItem: async id => items.delete(id),
    getCanonicalTripId: async id => id,
    getSyncMetadata: async () => null,
    getExpenseById: async () => null,
  };
  async function send(url, body, config) {
    calls.push({ url, body, key: config?.headers?.['Idempotency-Key'] });
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return typeof reply === 'function' ? reply(calls.at(-1)) : reply;
  }
  const client = {
    get: (url, config) => send(url, undefined, config),
    post: send,
    patch: send,
    delete: (url, config) => send(url, undefined, config),
  };
  const session = { active: true, epoch: 1 };
  const cache = {
    'db/sessionEpoch': {
      getSessionEpoch: () => session.epoch,
      assertSessionEpoch: epoch => {
        if (epoch !== session.epoch) throw Error('Offline account changed');
      },
      onSyncAccountChange: () => () => {},
      hasSyncAccount: () => session.active,
      getSyncAccountId: () => (session.active ? 'me' : null),
    },
    'hooks/@tanstack/react-query': { useQuery: options => options },
    'stores/auth.store': {
      useAuthStore: Object.assign(() => true, {
        getState: () => ({ isAuthenticated: true, user: { _id: 'me' } }),
      }),
    },

    'services/api/dashboard.api': {
      dashboardApi: {
        getDashboard: async () => {
          throw Error('Offline');
        },
      },
    },
    'utils/money/@tripsplit/domain': {},
    'services/widget/widgetService': {
      widgetService: { updateAllWidgets: async () => {} },
    },
    db: { getLocalDatabase: () => db },
    'services/api/client': { __esModule: true, default: client },
    'sync/conflictResolver': {
      ConflictResolver: {
        evaluateExpenseConflict: () => ({ resolution: 'APPLY' }),
      },
    },
    'providers/QueryProvider': {
      queryClient: {
        invalidateQueries() {},
        setQueryData() {},
        cancelQueries: async () => {},
        setQueriesData() {},
      },
    },
    'hooks/queryKeys': {
      queryKeys: {
        settlements: { detail() {}, summary() {} },
        expenses: { all: [], byTrip() {} },
        trips: { all: [], summary() {}, detail() {} },
      },
    },
    'repositories/expense.repository': {
      expenseRepository: { confirmServerExpense: async () => {} },
    },
  };
  if (realConflicts) delete cache['sync/conflictResolver'];
  if (realExpenses) {
    delete cache['repositories/expense.repository'];
    cache['repositories/@tripsplit/domain'] = {};
    cache['utils/uuid'] = {};
  }
  function load(name) {
    if (cache[name]) return cache[name];
    if (!source.has(name)) {
      const code = fs.readFileSync(
        path.join(__dirname, '../src', name + '.ts'),
        'utf8',
      );
      source.set(
        name,
        ts.transpileModule(code, {
          compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2022,
          },
        }).outputText,
      );
    }
    const result = (cache[name] = {});
    new Function('exports', 'require', 'console', '__DEV__', source.get(name))(
      result,
      request => load(path.posix.join(path.posix.dirname(name), request)),
      { log() {}, warn() {}, error() {} },
      false,
    );
    return result;
  }
  return {
    session,
    db,
    calls,
    replies,
    items,
    load,
    queue: load('sync/syncQueue').syncQueue,
    engine: load('sync/syncEngine').syncEngine,
    api: load('services/api/expenses.api').expensesApi,
  };
}

const id = '833a9a65-8593-450a-8978-f8dcb33815f1';
const timeout = () =>
  Object.assign(new Error('Timed out'), { code: 'TIMEOUT' });

test('template creation returns the durable key and retries the original endpoint', async () => {
  const { calls, replies, items, engine, load } = fixture();
  const input = { title: 'Weekend', baseCurrency: 'USD' };
  const local = await load(
    'repositories/trip.repository',
  ).tripRepository.createTripLocally(input, false, 'weekend');
  assert.ok(items.has(local.clientOperationId));
  replies.push(timeout(), timeout());
  await assert.rejects(
    load('services/api/trips.api').tripsApi.createFromTemplate('weekend', {
      ...input,
      clientOperationId: local.clientOperationId,
    }),
  );
  await engine.pushPendingChanges(true);
  assert.equal(calls[0].key, local.clientOperationId);
  assert.equal(calls[0].url, '/trips/template/weekend');
  assert.deepEqual(calls[1], calls[0]);
});

test('failed archive keeps the same key and leaves later work pending', async () => {
  const { calls, replies, queue, items, engine } = fixture();
  const first = await queue.enqueue(id, 'expense', 'x', 'DELETE', {});
  const second = await queue.enqueue(
    '633a9a65-8593-450a-8978-f8dcb33815f1',
    'expense',
    'y',
    'DELETE',
    {},
  );
  replies.push(timeout(), {}, {});
  assert.equal((await engine.pushPendingChanges(true)).pushedCount, 0);
  assert.equal(first.status, 'PENDING');
  assert.equal(first.retryCount, 0);
  assert.equal(second.status, 'PENDING');
  assert.equal(second.lastAttemptAt, undefined);
  assert.equal((await engine.pushPendingChanges(true)).pushedCount, 2);
  assert.deepEqual(
    calls.map(x => x.key),
    [id, id, second.id],
  );
  assert.equal(items.size, 0);
});

test('a server failure increments backoff once and replay reuses the update key', async () => {
  const { calls, replies, queue, engine } = fixture();
  const item = await queue.enqueue(id, 'expense', 'x', 'UPDATE', {
    title: 'Taxi',
  });
  replies.push(Object.assign(new Error('busy'), { statusCode: 503 }), {
    data: {},
  });
  await engine.pushPendingChanges();
  assert.equal(item.retryCount, 1);
  assert.equal((await queue.getPendingOperations()).length, 0);
  assert.equal((await engine.pushPendingChanges(true)).pushedCount, 1);
  assert.equal(calls[0].key, id);
  assert.deepEqual(calls[1], calls[0]);
});

test('create timeout and missing server ID retain the original operation until confirmation', async () => {
  const { calls, replies, queue, items, engine, api } = fixture();
  const body = {
    clientOperationId: id,
    title: 'Taxi',
    amountLocal: 5,
    tripId: 't',
    stopId: '65f000000000000000000777',
    currency: 'INR',
    expectedStopRate: {
      localCurrency: 'INR',
      baseCurrency: 'INR',
      exchangeRate: 1,
    },
  };
  await queue.enqueue(
    id,
    'expense',
    'x',
    'CREATE',
    { ...body, _queuedDirect: true },
    't',
  );
  replies.push(
    timeout(),
    { data: {} },
    {
      success: true,
      data: {
        expense: {
          _id: 'server',
          amountLocal: 5,
          amountBase: 5,
          localCurrency: 'INR',
          baseCurrency: 'INR',
          exchangeRateUsed: 1,
        },
      },
    },
  );
  await assert.rejects(api.create(body));
  assert.equal((await engine.pushPendingChanges(true)).pushedCount, 0);
  assert.equal(items.size, 1);
  assert.equal((await engine.pushPendingChanges(true)).pushedCount, 1);
  assert.equal(calls[0].key, id);
  assert.deepEqual(calls[1], calls[0]);
  assert.deepEqual(calls[2], calls[0]);
  assert.equal(items.size, 0);
});

test('reviewed unresolved stop and legacy foreign receipt remain manual conflicts without dispatch', async () => {
  const { calls, queue, engine, items, db } = fixture();
  const stop = '65f000000000000000000777';
  const base = {
    tripId: 't',
    title: 'Synthetic fare',
    amountLocal: 20000,
    currency: 'IDR',
  };
  await queue.enqueue(
    id,
    'expense',
    'x',
    'CREATE',
    {
      ...base,
      stopId: 'stop_unresolved',
      expectedStopRate: {
        localCurrency: 'IDR',
        baseCurrency: 'INR',
        exchangeRate: 0.005,
      },
    },
    't',
  );
  const oldId = 'd45641d2-5494-493b-aa76-333992a929e9';
  db.getExpenseById = async () => ({
    tripId: 't',
    stopId: stop,
    currency: 'IDR',
    baseCurrency: 'INR',
    exchangeRateUsed: 0.005,
    amountMinor: 2000000,
  });
  await queue.enqueue(
    oldId,
    'expense',
    'y',
    'CREATE',
    { ...base, stopId: stop, _queuedDirect: true },
    't',
  );
  const outcome = await engine.pushPendingChanges(true);
  assert.equal(outcome.conflicts, 2);
  assert.equal(calls.length, 0);
  for (const item of items.values()) {
    assert.equal(item.status, 'CONFLICT');
    assert.match(item.lastError, /^EXPENSE_RATE_REVIEW_REQUIRED:/);
    assert.equal(await queue.retryConflict(item.id), false);
  }
});

test('reviewed invalid-current 409 stays manual; rate adapter 503 keeps the same receipt for retry', async () => {
  const { calls, queue, engine, replies, items } = fixture();
  const proof = {
    localCurrency: 'IDR',
    baseCurrency: 'INR',
    exchangeRate: 0.005,
  };
  const body = {
    clientOperationId: id,
    tripId: 't',
    stopId: '65f000000000000000000777',
    title: 'Fare',
    amountLocal: 20000,
    currency: 'IDR',
    expectedStopRate: proof,
  };
  await queue.enqueue(
    id,
    'expense',
    'x',
    'CREATE',
    { ...body, _queuedDirect: true },
    't',
  );
  replies.push(
    Object.assign(new Error('Rate service temporarily unavailable'), {
      statusCode: 503,
      code: 'EXPENSE_RATE_REVIEW_REQUIRED',
    }),
  );
  const first = await engine.pushPendingChanges(true);
  assert.equal(first.conflicts, 0);
  assert.equal(items.get(id).status, 'FAILED');
  replies.push(
    Object.assign(new Error('Invalid current rate'), {
      statusCode: 409,
      code: 'INVALID_STOP_EXCHANGE_RATE',
    }),
  );
  const second = await engine.pushPendingChanges(true);
  assert.equal(second.conflicts, 1);
  assert.equal(items.get(id).status, 'CONFLICT');
  assert.match(items.get(id).lastError, /^EXPENSE_RATE_REVIEW_REQUIRED:/);
  assert.deepEqual(calls[0], calls[1]);
  assert.deepEqual(
    JSON.parse(items.get(id).payloadJson).expectedStopRate,
    proof,
  );
  assert.equal(await queue.retryConflict(id), false);
});

test('legacy exact same-currency receipt verifies live selected stop and replays unchanged, never manufactures proof', async () => {
  const { calls, queue, engine, replies, items, db } = fixture();
  const stopId = '65f000000000000000000777';
  const body = {
    clientOperationId: id,
    tripId: 't',
    stopId,
    title: 'Synthetic fare',
    amountLocal: 5,
  };
  db.getExpenseById = async () => ({
    tripId: 't',
    stopId,
    currency: 'INR',
    baseCurrency: 'INR',
    exchangeRateUsed: 1,
    amountMinor: 500,
  });
  await queue.enqueue(
    id,
    'expense',
    'x',
    'CREATE',
    { ...body, _queuedDirect: true },
    't',
  );
  replies.push(
    {
      success: true,
      data: {
        trip: {
          _id: 't',
          baseCurrency: 'INR',
          stops: [
            {
              _id: stopId,
              currency: 'INR',
              currentExchangeRate: 1,
            },
          ],
        },
      },
    },
    { success: true, data: { expense: { _id: 'server' } } },
  );
  assert.equal((await engine.pushPendingChanges(true)).pushedCount, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, '/trips/t');
  assert.equal(calls[1].url, '/expenses');
  assert.deepEqual(calls[1].body, body);
  assert.equal(calls[1].key, id);
  assert.equal(items.size, 0);
});

test('settlement confirmation retries the same claim and key after response loss', async () => {
  const { calls, queue, engine, replies, items } = fixture();
  await queue.enqueue(id, 'settlement', 'tx', 'UPDATE', {
    action: 'confirm',
    tripId: 'trip',
    claimId: 'claim_123',
  });
  replies.push(timeout(), { success: true });
  await engine.pushPendingChanges(true);
  assert.equal(items.size, 1);
  await engine.pushPendingChanges(true);
  assert.equal(items.size, 0);
  assert.equal(calls[0].url, '/settlements/trip/trip/transactions/tx/confirm');
  assert.equal(calls[0].key, id);
  assert.equal(calls[0].body.claimId, 'claim_123');
  assert.deepEqual(calls[1], calls[0]);
});

test('reviewed payer queue retains original UUID and exact review after lost response; missing review never posts', async () => {
  const { calls, queue, engine, replies, items, db } = fixture();
  const metadata = new Map();
  db.getSyncMetadata = async key => metadata.get(key) ?? null;
  db.setSyncMetadata = async (key, value) => metadata.set(key, value);
  await queue.enqueue(id, 'settlement', 'tx', 'UPDATE', {
    action: 'settle_single',
    tripId: 'trip',
    version: 4,
    claimId: null,
    currency: 'INR',
    balance: 200,
    paymentMethod: 'cash',
    partialAmount: 70,
  });
  replies.push(timeout(), {
    success: true,
    data: {
      transaction: {
        _id: 'tx',
        version: 5,
        claimId: 'claim_new',
        status: 'initiated',
        amountBase: 200,
        baseCurrency: 'INR',
        claimedAmountBase: 70,
      },
    },
  });
  assert.equal((await engine.pushPendingChanges(true)).pushedCount, 0);
  assert.equal(items.size, 1);
  assert.equal((await engine.pushPendingChanges(true)).pushedCount, 1);
  assert.equal(items.size, 0);
  assert.deepEqual(calls[1], calls[0]);
  assert.equal(calls[0].key, id);
  assert.deepEqual(calls[0].body, {
    paymentMethod: 'cash',
    version: 4,
    claimId: null,
    partialAmount: 70,
  });
  await queue.enqueue(id, 'settlement', 'tx', 'UPDATE', {
    action: 'settle_single',
    tripId: 'trip',
    partialAmount: 50,
  });
  assert.equal((await engine.pushPendingChanges(true)).conflicts, 1);
  assert.equal(calls.length, 2);
  assert.equal(items.get(id).status, 'CONFLICT');
});

test('SET-01 withdrawn or replaced claim stays a manual conflict and legacy missing identity never posts', async () => {
  for (const activeClaim of [null, 'replacement']) {
    const { calls, queue, engine, replies, items } = fixture();
    await queue.enqueue(id, 'settlement', 'tx', 'UPDATE', {
      action: 'confirm',
      tripId: 'trip',
      claimId: 'withdrawn',
    });
    let serverClaim = activeClaim;
    replies.push(req => {
      if (req.body.claimId !== serverClaim)
        throw Object.assign(Error('Stale payment claim'), { statusCode: 409 });
      serverClaim = null;
      return { success: true };
    });
    const result = await engine.pushPendingChanges(true);
    assert.equal(result.pushedCount, 0);
    assert.equal(result.conflicts, 1);
    assert.equal(items.get(id).status, 'CONFLICT');
    assert.equal(serverClaim, activeClaim);
    assert.equal(calls[0].body.claimId, 'withdrawn');
  }
  const { calls, queue, engine, items } = fixture();
  await queue.enqueue(id, 'settlement', 'tx', 'UPDATE', {
    action: 'confirm',
    tripId: 'trip',
  });
  const result = await engine.pushPendingChanges(true);
  assert.equal(result.conflicts, 1);
  assert.equal(items.get(id).status, 'CONFLICT');
  assert.equal(calls.length, 0);
});

test('SYNC-03 lost response after commit, engine restart and malformed ack preserve operation until one confirmed mutation', async () => {
  const { calls, queue, engine, replies, items, load } = fixture();
  await queue.enqueue(id, 'settlement', 'tx', 'UPDATE', {
    action: 'confirm',
    tripId: 'trip',
    claimId: 'claim_123',
  });
  const committed = new Map();
  let mutations = 0;
  const fakeServer = mode => req => {
    const previous = committed.get(req.key);
    if (previous) assert.deepEqual(previous, req);
    else {
      mutations++;
      committed.set(req.key, req);
    }
    if (mode === 'lost') throw timeout();
    if (mode === 'malformed') return { success: false };
    return { success: true };
  };
  replies.push(fakeServer('lost'));
  assert.equal((await engine.pushPendingChanges(true)).pushedCount, 0);
  // Simulate storage serialization across process restart; use a fresh engine.
  const stored = JSON.parse(JSON.stringify(items.get(id)));
  items.clear();
  items.set(stored.id, stored);
  const restarted = new (load('sync/syncEngine').SyncEngine)();
  replies.push(fakeServer('malformed'));
  assert.equal((await restarted.pushPendingChanges(true)).pushedCount, 0);
  assert.equal(items.get(id).status, 'FAILED');
  replies.push(fakeServer('ok'));
  assert.equal((await restarted.pushPendingChanges(true)).pushedCount, 1);
  assert.equal(items.size, 0);
  assert.equal(mutations, 1);
  assert.deepEqual(calls[0], calls[1]);
  assert.deepEqual(calls[0], calls[2]);
});

test('a revert never initiates payment and unknown actions never post', async () => {
  const { calls, queue, engine, replies, items } = fixture();
  await queue.enqueue(id, 'settlement', 'tx', 'DELETE', {
    tripId: 'trip',
    reason: 'Withdrawn',
    claimId: 'claim-reviewed',
    version: 2,
  });
  replies.push({ success: true, data: { closedClaimId: 'claim-reviewed' } });
  await engine.pushPendingChanges(true);
  assert.equal(calls[0].url, '/settlements/trip/trip/transactions/tx/revert');
  assert.equal(calls[0].key, id);
  assert.deepEqual(calls[0].body, {
    claimId: 'claim-reviewed',
    version: 2,
    reason: 'Withdrawn',
  });
  await queue.enqueue(id, 'settlement', 'tx', 'UPDATE', {
    action: 'unknown',
    tripId: 'trip',
  });
  await engine.pushPendingChanges(true);
  assert.equal(calls.length, 1);
  assert.equal(items.size, 1);
});

test('reviewed queued revert keeps same UUID and exact claim/version until committed match; old entries never post', async () => {
  const { calls, queue, engine, replies, items } = fixture();
  await queue.enqueue(id, 'settlement', 'tx', 'DELETE', { tripId: 'trip' });
  assert.equal((await engine.pushPendingChanges(true)).conflicts, 1);
  assert.equal(items.get(id).status, 'CONFLICT');
  assert.equal(calls.length, 0);
  const valid = '91f592b3-497b-4a9c-8694-4ebcc61ec091';
  await queue.enqueue(valid, 'settlement', 'tx', 'UPDATE', {
    action: 'revert',
    tripId: 'trip',
    claimId: 'claim-a',
    version: 7,
  });
  replies.push(
    timeout(),
    { success: true, data: { closedClaimId: 'replacement' } },
    { success: true, data: { closedClaimId: 'claim-a' } },
  );
  assert.equal((await engine.pushPendingChanges(true)).pushedCount, 0);
  assert.equal(items.get(valid).status, 'PENDING');
  assert.equal((await engine.pushPendingChanges(true)).pushedCount, 0);
  assert.equal(items.get(valid).status, 'FAILED');
  assert.equal((await engine.pushPendingChanges(true)).pushedCount, 1);
  assert.equal(items.has(valid), false);
  assert.equal(items.get(id).status, 'CONFLICT');
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0], calls[1]);
  assert.deepEqual(calls[1], calls[2]);
  assert.deepEqual(calls[0].body, { claimId: 'claim-a', version: 7 });
  assert.equal(calls[0].key, valid);
  await queue.enqueue('old-non-uuid', 'settlement', 'tx', 'UPDATE', {
    action: 'confirm',
    tripId: 'trip',
    claimId: 'x',
  });
  assert.equal((await engine.pushPendingChanges(true)).conflicts, 1);
  assert.equal(items.get('old-non-uuid').status, 'CONFLICT');
  assert.equal(calls.length, 3);
});

test('unbound accounts skip storage scans and all network work', async () => {
  const { queue, engine, session, db, calls } = fixture();
  session.active = false;
  db.getPendingSyncQueue = () => assert.fail('unbound read');
  assert.deepEqual(await queue.getPendingOperations(true), []);
  assert.equal((await engine.sync()).pushedCount, 0);
  assert.equal(calls.length, 0);
});

test('switch during queue scan prevents dispatch', async () => {
  const { queue, engine, db, calls, session } = fixture();
  const item = await queue.enqueue(id, 'expense', 'x', 'DELETE', {});
  db.getPendingSyncQueue = async () => {
    session.epoch++;
    return [item];
  };
  await assert.rejects(engine.pushPendingChanges(true), /account changed/);
  assert.equal(calls.length, 0);
  assert.equal(item.status, 'PENDING');
});

test('late responses cannot acknowledge, fail, or dispatch another account operation', async () => {
  for (const failure of [false, true]) {
    const { queue, engine, items, calls, replies, session } = fixture();
    await queue.enqueue(id, 'expense', 'x', 'DELETE', {});
    await queue.enqueue('other', 'expense', 'y', 'DELETE', {});
    const replacement = { status: 'PENDING' };
    replies.push({
      then(resolve, reject) {
        session.epoch++;
        items.set(id, replacement);
        if (failure) reject(timeout());
        else resolve({ success: true });
      },
    });
    await assert.rejects(engine.pushPendingChanges(true), /account changed/);
    assert.deepEqual(items.get(id), { status: 'PENDING' });
    assert.equal(calls.length, 1);
  }
});

test('pull response from a previous session never reaches local tables or cursor', async () => {
  const { engine, db, replies, session } = fixture();
  let writes = 0;
  db.getSyncMetadata = async () => null;
  db.saveTrip = db.setSyncMetadata = async () => {
    writes++;
  };
  replies.push({
    then(resolve) {
      session.epoch++;
      resolve({
        data: { serverTimestamp: '2026-12-01', trips: [{ _id: 'old' }] },
      });
    },
  });
  await assert.rejects(engine.pullRemoteChanges(), /account changed/);
  assert.equal(writes, 0);
});

function apiFixture() {
  const session = { epoch: 1 };
  const callbacks = {};
  const axios = {
    getUri: config => config.url,
    create: options => ({
      capture: (callbacks.adapter = options.adapter),
      interceptors: {
        request: {
          use(fn) {
            callbacks.request = fn;
          },
        },
        response: {
          use(fn, err) {
            callbacks.response = fn;
            callbacks.error = err;
          },
        },
      },
      async post(url, data, config) {
        return callbacks.request({
          ...config,
          url,
          headers: {},
          method: 'post',
        });
      },
    }),
  };
  const writes = [];
  const storage = {
    getTokens: async () => ({ accessToken: 'old', refreshToken: 'refresh' }),
    saveTokens: async tokens => writes.push(tokens),
  };
  const dependencies = {
    axios,
    '../../config': { API_URL: 'https://example.test' },
    '../../utils/storage': { storage },
    '../../db/sessionEpoch': { getSessionEpoch: () => session.epoch },
    '../logger/appLogger': { appLogger: { warn() {}, error() {} } },
    '../../stores/auth.store': {
      useAuthStore: {
        getState: () => ({ logout: () => writes.push('logout') }),
      },
    },
  };
  const code = fs.readFileSync(
    path.join(__dirname, '../src/services/api/client.ts'),
    'utf8',
  );
  const out = {};
  new Function(
    'exports',
    'require',
    '__DEV__',
    ts.transpileModule(code, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText,
  )(out, name => dependencies[name], false);
  return {
    client: out.default,
    clear: out.clearApiEtagCache,
    session,
    storage,
    callbacks,
    axios,
    writes,
  };
}

test('account switch while awaiting credentials stops dispatch before token attachment', async () => {
  const { client, session, storage } = apiFixture();
  storage.getTokens = async () => {
    session.epoch++;
    return { accessToken: 'new' };
  };
  await assert.rejects(client.post('/expenses', {}), {
    code: 'SESSION_CHANGED',
  });
});

test('late refresh neither saves previous tokens nor logs out the new user', async () => {
  const { callbacks, session, axios, writes } = apiFixture();
  axios.post = async () => {
    session.epoch++;
    return { data: { data: { tokens: { accessToken: 'stale' } } } };
  };
  await assert.rejects(
    callbacks.error({
      config: { _sessionEpoch: 1, url: '/expenses', headers: {} },
      response: { status: 401 },
    }),
    { code: 'SESSION_CHANGED' },
  );
  assert.deepEqual(writes, []);
});

test('a delayed token write cannot overtake logout or the next sign-in', async () => {
  let release;
  const paused = new Promise(resolve => {
    release = resolve;
  });
  const values = new Map();
  async function write(key, value) {
    if (value.includes('refused')) return false;
    if (value.includes('previous')) await paused;
    values.set(key, value);
  }
  const dependencies = {
    'react-native-keychain': {
      ACCESSIBLE: {},
      setGenericPassword: write,
      getGenericPassword: async () =>
        values.has('tokens') && { password: values.get('tokens') },
      resetGenericPassword: async () => values.clear(),
    },
  };
  const code = fs.readFileSync(
    path.join(__dirname, '../src/core/storage/SecureStorage.ts'),
    'utf8',
  );
  const out = {};
  new Function(
    'exports',
    'require',
    ts.transpileModule(code, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText,
  )(out, name => dependencies[name]);
  const store = out.SecureStorage;
  const previous = store.saveTokens({
    accessToken: 'previous',
    refreshToken: 'previous-refresh',
  });
  await Promise.resolve();
  const logout = store.clearTokens();
  const cleared = store.getTokens();
  const next = { accessToken: 'next', refreshToken: 'next-refresh' };
  const login = store.saveTokens(next);
  release();
  await Promise.all([previous, logout, login]);
  assert.equal(await cleared, null);
  await assert.rejects(
    store.saveTokens({ accessToken: 'refused' }),
    /Unable to save/,
  );
  assert.deepEqual(await store.getTokens(), next);
});

for (const [currency, major, minor] of [
  ['JPY', 1500, 1500],
  ['KWD', 1.234, 1234],
  ['INR', 12.34, 1234],
]) {
  test(
    'IMP-17 repeats pull and retains unreviewed minor-only draft for ' +
      currency,
    async () => {
      const { engine, db, calls, replies, queue } = fixture();
      const records = new Map();
      db.getSyncMetadata = async () => null;
      db.setSyncMetadata = async () => {};
      db.getExpenseById = async key => records.get(key);
      db.saveExpense = async row => records.set(row.id, row);
      let trip;
      db.saveTrip = async row => {
        trip = row;
      };
      for (let i = 0; i < 2; i++) {
        replies.push({
          success: true,
          data: {
            serverTimestamp: '2026-12-01T00:00:00.000Z',
            trips: [
              {
                _id: 't',
                title: 'Synthetic trip',
                status: 'active',
                startDate: '2026-12-01',
                endDate: '2026-12-01',
                updatedAt: '2026-12-01T00:00:00.000Z',
                baseCurrency: currency,
                totalBudget: major,
                totalSpentBase: major,
                members: [
                  {
                    userId: 'me',
                    displayName: 'Synthetic self',
                    role: 'owner',
                    isActive: true,
                    totalPaidBase: major,
                    totalOwesBase: major,
                  },
                ],
                memberCount: 1,
              },
            ],
            expenses: [
              {
                _id: 'x',
                tripId: 't',
                amountLocal: major,
                localCurrency: currency,
                amountBase: 1.234,
                baseCurrency: 'KWD',
                title: 'Synthetic expense',
                category: 'other',
                stopId: 's',
                date: '2026-12-01',
                createdAt: '2026-12-01',
                updatedAt: '2026-12-01T00:00:00.000Z',
                exchangeRateUsed: 1,
                paidBy: 'me',
                paidByName: 'Synthetic self',
                splitMethod: 'personal',
                isSettled: true,
                isArchived: false,
                splits: [
                  {
                    userId: 'me',
                    displayName: 'Synthetic self',
                    amountLocal: major,
                    amountBase: 1.234,
                    isPaid: true,
                  },
                ],
              },
            ],
            settlements: [],
            revokedTripIds: [],
            hasMore: false,
            nextCursor: null,
          },
        });
        const result = await engine.pullRemoteChanges();
        assert.deepEqual(result.errors, []);
        assert.equal(trip.totalBudgetMinor, minor);
        assert.equal(trip.totalSpentMinor, minor);
        assert.equal(records.size, 1);
        assert.equal(records.get('x').amountMinor, minor);
        assert.equal(records.get('x').amountBaseMinor, 1234);
      }
      await queue.enqueue(
        id,
        'expense',
        'x',
        'CREATE',
        { amountMinor: minor, currency, tripId: 't', title: 'Fare' },
        't',
      );
      const before = calls.length;
      const result = await engine.pushPendingChanges(true);
      assert.equal(result.pushedCount, 0);
      assert.equal(result.conflicts, 1);
      assert.equal(calls.length, before);
      const conflict = (await queue.getConflicts())[0];
      assert.equal(conflict.clientOperationId, id);
      assert.match(conflict.lastError, /^EXPENSE_RATE_REVIEW_REQUIRED:/);
      assert.equal(JSON.parse(conflict.payloadJson).amountMinor, minor);
    },
  );
}

test('IMP-17 offline dashboard groups currencies without an invented grand total', async () => {
  const { load, db } = fixture();
  db.getSyncMetadata = async () => null;
  const trips = [
    {
      id: 'j',
      status: 'active',
      baseCurrency: 'JPY',
      totalBudgetMinor: 1500,
      totalSpentMinor: 1500,
    },
    {
      id: 'k',
      status: 'active',
      baseCurrency: 'KWD',
      totalBudgetMinor: 1234,
      totalSpentMinor: 1234,
    },
  ];
  load('repositories/trip.repository').tripRepository.getLocalTrips =
    async () => trips;
  load(
    'repositories/expense.repository',
  ).expenseRepository.getDashboardExpenses = async id => [
    {
      category: 'food',
      paidBy: 'me',
      amountBase: id === 'j' ? 1500 : 1.234,
      baseCurrency: id === 'j' ? 'JPY' : 'KWD',
    },
  ];
  load('hooks/queryKeys').queryKeys.dashboard = { full: () => [] };
  const dashboard = await load('hooks/useDashboard').useDashboard().queryFn();
  assert.deepEqual(
    dashboard.activeTrips.map(t => t.totalSpent),
    [1500, 1.234],
  );
  assert.deepEqual(
    dashboard.categories.map(c => [c.currency, c.totalAmount, c.percentage]),
    [
      ['JPY', 1500, 100],
      ['KWD', 1.234, 100],
    ],
  );
  assert.equal(dashboard.quickStats.totalSpentBase, undefined);
  assert.equal(dashboard.quickStats.spentByCurrency.length, 2);
});

test('IMP-08 covers every local trip, limits only recent rows and rejects partial reads', async () => {
  const { db, load, session } = fixture();
  const lastSync = '2026-12-19T10:00:00.000Z';
  db.getSyncMetadata = async key => {
    assert.equal(key, 'last_sync_timestamp');
    return lastSync;
  };
  const trips = Array.from({ length: 51 }, (_, i) => ({
    id: String(i + 1),
    status: 'active',
    baseCurrency: 'USD',
  }));
  load('repositories/trip.repository').tripRepository.getLocalTrips =
    async () => trips;
  const repo = load('repositories/expense.repository').expenseRepository;
  repo.getDashboardExpenses = async id => [
    {
      category: 'food',
      paidBy: 'me',
      baseCurrency: 'USD',
      amountBase: Number(id),
      date: new Date(Number(id) * 1000).toISOString(),
    },
  ];
  load('hooks/queryKeys').queryKeys.dashboard = { full: () => [] };
  const fetch = load('hooks/useDashboard').useDashboard().queryFn;
  const result = await fetch();
  assert.equal(result.quickStats.totalExpenses, 51);
  assert.equal(result.quickStats.totalSpentBase, 1326);
  assert.equal(result.categories[0].totalAmount, 1326);
  assert.equal(result.recentExpenses.length, 10);
  assert.equal(result.recentExpenses[0].amountBase, 51);
  assert.deepEqual(result.localCoverage, { trips: 51, lastSync });
  assert.equal(result.balances, null);
  load('hooks/useDashboard').clearOfflineDashboardSnapshotCache();
  repo.getDashboardExpenses = async () => {
    throw Error('read failed');
  };
  await assert.rejects(fetch(), /read failed/);
  load('hooks/useDashboard').clearOfflineDashboardSnapshotCache();
  repo.getDashboardExpenses = async () => {
    session.epoch++;
    return [];
  };
  await assert.rejects(fetch(), /account changed/);
});

test('IMP-16 combines UTC dates, trip, currency and personal expense scope', async () => {
  const { db, load } = fixture();
  db.getSyncMetadata = async () => null;
  load('repositories/trip.repository').tripRepository.getLocalTrips =
    async () =>
      ['first', 'second'].map(id => ({
        id,
        status: 'active',
        baseCurrency: 'USD',
      }));
  const base = {
    paidBy: 'me',
    category: 'food',
    date: '2026-12-18T23:59:59.999Z',
    baseCurrency: 'USD',
    amountBase: 12,
  };
  load(
    'repositories/expense.repository',
  ).expenseRepository.getDashboardExpenses = async id => {
    assert.equal(id, 'second');
    return [
      base,
      { ...base, date: '2026-12-19T00:00:00Z' },
      { ...base, baseCurrency: 'EUR' },
      { ...base, paidBy: 'other' },
      {
        ...base,
        amountBase: 7,
        paidBy: 'other',
        splits: [{ userId: 'me', isPaid: false }],
      },
    ];
  };
  load('hooks/queryKeys').queryKeys.dashboard = {
    full: filters => ['dashboard', filters],
  };
  const fetch = type =>
    load('hooks/useDashboard')
      .useDashboard({
        type,
        tripId: 'second',
        currency: 'usd',
        startDate: '2026-12-18',
        endDate: '2026-12-18',
      })
      .queryFn();
  assert.equal((await fetch('all')).quickStats.totalSpentBase, 19);
  assert.equal((await fetch('you_owe')).quickStats.totalSpentBase, 7);
  assert.equal((await fetch('you_paid')).quickStats.totalSpentBase, 12);
  await assert.rejects(fetch('invalid'), /Unsupported/);
});

test('dashboard repository uses synced and pending shares, excluding other members', async () => {
  const { load, db } = fixture(true);
  const repo = load('repositories/expense.repository').expenseRepository;
  const base = {
    paidBy: 'other',
    tripId: 'trip',
    currency: 'USD',
    baseCurrency: 'USD',
    amountBaseMinor: 50,
    amountMinor: 50,
    date: '2026-12-18',
    syncStatus: 'SYNCED',
  };
  db.getExpenses = async () => [
    { ...base, id: 'mine', paidBy: 'me' },
    {
      ...base,
      id: 'synced',
      rawJson: JSON.stringify({
        _id: 'synced',
        tripId: 'trip',
        localCurrency: 'USD',
        baseCurrency: 'USD',
        splits: [{ userId: 'me', isPaid: false }],
      }),
    },
    {
      ...base,
      id: 'excluded',
      rawJson: JSON.stringify({
        _id: 'excluded',
        tripId: 'trip',
        localCurrency: 'USD',
        baseCurrency: 'USD',
        splits: [{ userId: 'other' }],
      }),
    },
    { ...base, id: 'draft', syncStatus: 'PENDING' },
  ];
  db.getExpenseSplits = async key => {
    assert.equal(key, 'draft');
    return [
      { userId: 'me', amountMinor: 50, amountBaseMinor: 50, isPaid: false },
    ];
  };
  const rows = await repo.getDashboardExpenses('trip', new Set(['me']));
  assert.deepEqual(
    rows.map(row => row._id),
    ['mine', 'synced', 'draft'],
  );
});

test('IMP-14 v1 equal and exact expense vectors through local split creation', () => {
  const { load } = fixture(true);
  const repo = load('repositories/expense.repository').expenseRepository;
  const { splitEqual, toMinorUnits } = load('utils/money/money');
  const vectors = require('./expense-v1.json');
  const members = ['a', 'b', 'c'].map(userId => ({
    userId,
    displayName: userId,
  }));
  assert.equal(vectors.version, 1);
  for (const [currency, amount, expected] of vectors.equal) {
    assert.deepEqual(
      splitEqual(toMinorUnits(amount, currency), members).map(
        m => m.amountMinor,
      ),
      expected,
    );
  }
  const { exactExpenseV1 } = load('utils/money/exactExpenseV1');
  const { getCurrencyConfig } = load('utils/money/money');
  for (const [currency, amountLocal, parts, expected, ids] of vectors.exact) {
    const shares = parts.map((value, i) => ({
      userId: ids?.[i] ?? members[i].userId,
      amountLocal: value,
    }));
    assert.deepEqual(
      exactExpenseV1(
        { currency, amountLocal, members: shares },
        getCurrencyConfig(currency).decimals,
      ),
      expected,
    );
  }
  assert.throws(
    () =>
      repo.computeLocalSplits(
        'expense',
        'USD',
        1,
        100,
        100,
        'a',
        'a',
        {
          method: 'exact',
          members: [
            { userId: 'a', amountLocal: 0.501 },
            { userId: 'b', amountLocal: 0.499 },
          ],
        },
        members,
      ),
    /precision/,
  );
});

test('SEC-07 identical URL and header cannot reuse a previous session response', async t => {
  const { callbacks, session, clear } = apiFixture();
  const req = {
    url: 'https://example.test/dashboard',
    method: 'get',
    headers: {},
  };
  let pending;
  let signal;
  const calls = [];
  const original = global.fetch;
  t.after(() => {
    global.fetch = original;
  });
  global.fetch = async (_, options) => {
    calls.push(options.headers);
    signal = options.signal;
    if (calls.length === 4)
      await new Promise(resolve => {
        pending = resolve;
      });
    return calls.length === 1 || calls.length === 4
      ? new Response('{"owner":"A"}', { headers: { etag: 'private' } })
      : new Response(null, { status: 304 });
  };
  assert.deepEqual((await callbacks.adapter(req)).data, { owner: 'A' });
  assert.deepEqual((await callbacks.adapter(req)).data, { owner: 'A' });
  assert.equal(calls[1]['If-None-Match'], 'private');
  session.epoch++;
  assert.deepEqual((await callbacks.adapter(req)).data, {});
  assert.equal(calls[2]['If-None-Match'], undefined);
  const late = callbacks.adapter(req);
  session.epoch++;
  clear();
  assert.equal(signal.aborted, true);
  pending();
  await assert.rejects(late, /session changed/);
  assert.deepEqual((await callbacks.adapter(req)).data, {});
});

test('IMP-17 restores server precision and groups missing FX by source currency without changing pending rows', async () => {
  const { load, db } = fixture(true);
  db.getSyncMetadata = async () => null;
  load('repositories/trip.repository').tripRepository.getLocalTrips =
    async () => [{ id: 't', baseCurrency: 'INR' }];
  const base = {
    tripId: 't',
    paidBy: 'me',
    currency: 'JPY',
    baseCurrency: 'KWD',
    amountMinor: 150000,
    amountBaseMinor: 0,
    category: 'food',
    date: '2026-12-18',
    syncStatus: 'SYNCED',
  };
  const source = {
    amountLocal: 1500,
    localCurrency: 'JPY',
    baseCurrency: 'KWD',
  };
  db.getExpenses = async () => [
    {
      ...base,
      id: 'local',
      rawJson: JSON.stringify({ ...source, _id: 'local', tripId: 't' }),
    },
    {
      ...base,
      id: 'converted',
      amountBaseMinor: 123,
      rawJson: JSON.stringify({
        ...source,
        _id: 'converted',
        tripId: 't',
        amountBase: 1.234,
      }),
    },
    {
      ...base,
      id: 'pending',
      amountBaseMinor: 1,
      syncStatus: 'PENDING',
      rawJson: JSON.stringify(source),
    },
  ];
  load('hooks/queryKeys').queryKeys.dashboard = { full: () => [] };
  const fetch = currency =>
    load('hooks/useDashboard').useDashboard({ currency }).queryFn();
  const result = await fetch();
  assert.deepEqual(result.quickStats.spentByCurrency, [
    { currency: 'JPY', total: 1500 },
    { currency: 'KWD', total: 1.235 },
  ]);
  assert.equal(result.quickStats.totalSpentBase, undefined);
  assert.equal((await fetch('JPY')).quickStats.totalExpenses, 1);
  assert.equal((await fetch('KWD')).quickStats.totalExpenses, 2);
});

test('IMP-17 verified synced snapshot repairs read-only offline expense values, never pending or mismatched source', async () => {
  const { load, db } = fixture(true);
  const repo = load('repositories/expense.repository').expenseRepository;
  const fixtures = [
    ['JPY', 1500, 150000],
    ['KWD', 1.234, 123],
    ['INR', 12.34, 1200],
  ];
  for (const [currency, amount, oldMinor] of fixtures) {
    const local = {
      id: 'x',
      tripId: 't',
      currency,
      baseCurrency: currency,
      amountMinor: oldMinor,
      amountBaseMinor: oldMinor,
      syncStatus: 'SYNCED',
      date: '2026-12-18',
      rawJson: JSON.stringify({
        _id: 'x',
        tripId: 't',
        localCurrency: currency,
        baseCurrency: currency,
        amountLocal: amount,
        amountBase: amount,
      }),
    };
    db.getExpenses = async () => [local];
    db.getExpenseSplits = async () => [];
    const [synced] = await repo.getTripExpenses('t');
    assert.equal(synced.amountLocal, amount);
    assert.equal(synced.amountBase, amount);
    const expected =
      local.amountMinor /
      (currency === 'JPY' ? 1 : currency === 'KWD' ? 1000 : 100);
    local.syncStatus = 'PENDING';
    assert.equal((await repo.getTripExpenses('t'))[0].amountLocal, expected);
    local.syncStatus = 'SYNCED';
    local.rawJson = JSON.stringify({
      _id: 'other',
      tripId: 't',
      localCurrency: currency,
      amountLocal: amount,
    });
    assert.equal((await repo.getTripExpenses('t'))[0].amountLocal, expected);
    local.rawJson = JSON.stringify({
      _id: 'x',
      tripId: 't',
      localCurrency: 'USD',
      amountLocal: amount,
    });
    assert.equal((await repo.getTripExpenses('t'))[0].amountLocal, expected);
    assert.equal(local.amountMinor, oldMinor);
  }
});

test('IMP-17 compares actual currency exponents and retains pending drafts across old or conflicting pull', async () => {
  for (const [currency, major, minor] of [
    ['JPY', 1500, 1500],
    ['KWD', 1.234, 1234],
    ['INR', 12.34, 1234],
  ]) {
    const { load, db, queue, engine, replies, items } = fixture(false, true);
    const local = {
      id: 'x',
      tripId: 't',
      currency,
      baseCurrency: currency,
      amountMinor: minor,
      amountBaseMinor: minor,
      syncStatus: 'PENDING',
      updatedAt: '2026-12-18T12:00:00.000Z',
      title: 'Unsynced local edit',
    };
    db.getSyncMetadata = async () => null;
    db.setSyncMetadata = async () => {};
    db.getExpenseById = async key => (key === 'x' ? local : null);
    db.saveExpense = async () =>
      assert.fail('unsynced expense must not be overwritten');
    db.updateExpense = async (key, patch) => {
      assert.equal(key, 'x');
      Object.assign(local, patch);
    };
    await queue.enqueue(
      id,
      'expense',
      'x',
      'UPDATE',
      { amountLocal: major, currency, tripId: 't' },
      't',
    );
    const page = expense => {
      const row = {
        _id: 'x',
        tripId: 't',
        stopId: 's',
        title: 'Synthetic expense',
        category: 'other',
        amountLocal: major,
        localCurrency: currency,
        amountBase: major,
        baseCurrency: currency,
        updatedAt: '2026-12-18T13:00:00.000Z',
        createdAt: '2026-12-18T10:00:00.000Z',
        date: '2026-12-18',
        exchangeRateUsed: 1,
        paidBy: 'me',
        paidByName: 'Synthetic self',
        splitMethod: 'personal',
        isSettled: true,
        isArchived: false,
        ...expense,
      };
      return {
        success: true,
        data: {
          serverTimestamp: '2026-12-19T00:00:00.000Z',
          trips: [],
          expenses: [
            {
              ...row,
              splits: [
                {
                  userId: 'me',
                  displayName: 'Synthetic self',
                  amountLocal: row.amountLocal,
                  amountBase: row.amountBase,
                  isPaid: true,
                },
              ],
            },
          ],
          settlements: [],
          revokedTripIds: [],
          hasMore: false,
          nextCursor: null,
        },
      };
    };
    replies.push(
      page({}),
      page({ amountLocal: major + 1, updatedAt: '2026-12-18T11:00:00.000Z' }),
      page({
        amountLocal: major + 1,
        localCurrency: 'ZZZ',
        amountBase: undefined,
        baseCurrency: undefined,
      }),
      page({ amountLocal: major + 1 }),
    );
    for (let i = 0; i < 3; i++) {
      const result = await engine.pullRemoteChanges();
      if (i === 2) assert.match(result.errors[0], /split snapshot unavailable/);
      else assert.deepEqual(result.errors, []);
      assert.equal(local.syncStatus, 'PENDING');
      assert.equal(items.get(id).status, 'PENDING');
    }
    assert.deepEqual((await engine.pullRemoteChanges()).errors, []);
    assert.equal(local.syncStatus, 'CONFLICT');
    assert.equal(items.get(id).status, 'CONFLICT');
    assert.equal(local.amountMinor, minor);
    assert.equal(local.title, 'Unsynced local edit');
  }
});
