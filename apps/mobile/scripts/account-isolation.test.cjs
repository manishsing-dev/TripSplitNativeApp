const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');

function loadDb(files, web = false) {
  const sqlite = {
    openDatabaseAsync: async name => {
      if (!files.has(name)) files.set(name, new DatabaseSync(':memory:'));
      const db = files.get(name);
      return {
        execAsync: async q => db.exec(q),
        runAsync: async (q, args = []) => db.prepare(q).run(...args),
        getAllAsync: async (q, args = []) => db.prepare(q).all(...args),
        closeAsync: async () => {},
      };
    },
  };
  const modules = {
    'expo-sqlite': sqlite,
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: {
        getItem: async k => files.get(k) ?? null,
        setItem: async (k, v) => files.set(k, v),
        multiRemove: async keys => keys.forEach(k => files.delete(k)),
      },
    },
    './remap.utils': {},
  };
  for (const name of [
    'sessionEpoch',
    web ? 'web.adapter' : 'sqlite.adapter.native',
    web ? 'index.web' : 'index.native',
  ]) {
    const src = fs.readFileSync(
      path.join(__dirname, '../src/db/', name + '.ts'),
      'utf8',
    );
    const js = ts.transpileModule(src, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2021,
      },
    }).outputText;
    new Function('exports', 'require', js)(
      (modules['./' + name] = {}),
      k => modules[k],
    );
  }
  return {
    bind: modules['./sessionEpoch'].bindSyncAccount,
    db: modules[web ? './index.web' : './index.native'].getLocalDatabase(),
  };
}

const input = {
  clientOperationId: 'operation',
  entityType: 'EXPENSE',
  entityId: 'local',
  operationType: 'CREATE',
  payloadJson: '{}',
};

for (const web of [false, true]) {
  test(
    (web ? 'AsyncStorage' : 'SQLite') +
      ' isolates colliding IDs and resumes interrupted work only for its owner',
    async () => {
      const files = new Map();
      const { bind, db } = loadDb(files, web);
      await assert.rejects(db.enqueueSync(input), /requires an account/);
      bind('a/b');
      const op = await db.enqueueSync(input);
      await db.updateSyncQueueItem(op.id, { status: 'SYNCING' });
      const late = db.getPendingSyncQueue(true);
      bind(null);
      bind('a_b');
      await assert.rejects(late, /account changed/);
      assert.deepEqual(await db.getPendingSyncQueue(true), []);
      await db.clearUserData();
      const restart = loadDb(files, web);
      restart.bind('a/b');
      await restart.db.resetStaleSyncingOperations();
      const rows = await restart.db.getPendingSyncQueue();
      assert.deepEqual(
        rows.map(r => [r.clientOperationId, r.status]),
        [['operation', 'PENDING']],
      );
      if (!web) files.forEach(file => file.close());
    },
  );
}

test('upgrade restores missing columns before building indexes on the legacy scoped file', async () => {
  const file = new DatabaseSync(':memory:');
  const files = new Map([['tripsplit_alice.db', file]]);
  const { bind, db } = loadDb(files);
  bind('alice');
  await db.enqueueSync(input);
  file.exec(
    'DROP INDEX idx_sync_queue_parent; ALTER TABLE sync_queue DROP COLUMN parent_id; DROP INDEX idx_expenses_receipt_hash; ALTER TABLE expenses DROP COLUMN receipt_hash;',
  );
  const next = loadDb(files);
  next.bind('alice');
  assert.equal(
    (await next.db.getPendingSyncQueue())[0].clientOperationId,
    'operation',
  );
  file.close();
});
