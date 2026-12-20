const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');

// Exercise the installed OP-SQLite JS wrapper and Metro shim. The native
// boundary returns rawRows and columnNames (OPUtils.cpp).
function nativeAdapter(files) {
  function compile(filename, deps, globals = {}) {
    const src = fs.readFileSync(
      path.resolve(__dirname, '..', filename),
      'utf8',
    );
    const js = ts.transpileModule(src, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2021,
      },
    }).outputText;
    const out = {};
    new Function('exports', 'require', 'global', js)(
      out,
      k => deps[k],
      globals,
    );
    return out;
  }
  const proxy = {
    open({ name }) {
      if (!files.has(name)) files.set(name, new DatabaseSync(':memory:'));
      const db = files.get(name);
      return {
        close() {},
        async execute(sql, args = []) {
          if (/^\s*SELECT/i.test(sql)) {
            const stmt = db.prepare(sql);
            stmt.setReturnArrays(true);
            return {
              rawRows: stmt.all(...args),
              columnNames: stmt.columns().map(c => c.name),
            };
          }
          if (!args.length) db.exec(sql);
          else db.prepare(sql).run(...args);
          return {};
        },
      };
    },
  };
  const op = compile(
    'node_modules/@op-engineering/op-sqlite/src/functions.ts',
    { 'react-native': { Platform: { OS: 'android' } } },
    { __OPSQLiteProxy: proxy },
  );
  return compile('src/shims/expo-sqlite.ts', {
    '@op-engineering/op-sqlite': op,
  });
}

function loadDb(files, web = false) {
  const sqlite = web ? undefined : nativeAdapter(files);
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
      await restart.db.updateSyncQueueItem(op.id, { status: 'CONFLICT' });
      assert.deepEqual(await restart.db.getPendingSyncQueue(true), []);
      assert.deepEqual(await restart.db.getQueueGroups(), [
        { entityType: input.entityType, status: 'CONFLICT', count: 1 },
      ]);
      const stale = restart.db.getQueueGroups();
      restart.bind('a_b');
      await assert.rejects(stale, /account changed/);
      assert.deepEqual(await restart.db.getQueueGroups(), []);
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
  await db.setSyncMetadata('cursor', 'stable');
  assert.equal(await db.getSyncMetadata('cursor'), 'stable');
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
