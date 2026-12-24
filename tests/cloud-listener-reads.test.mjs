import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module from 'node:module';
import { build } from 'esbuild';

// Two real LocalDatabase instances share one in-memory Firestore, as happens when
// Cloud Run briefly overlaps two containers. Every document returned is counted the
// way Firestore bills it, and map fields come back in a new order on every read,
// exactly as the real service does. No SDK, network or production file is used.
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const PERDOC = { activityLogs: 1000, inAppNotifications: 960, notificationAudit: 300, errorReports: 300, examSessions: 0 };

test('an overlapping instance reads only what changed, and never misses an external edit', async () => {
  const root = process.cwd(), sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'miras-listener-reads-'));
  const documents = new Map(), versions = new Map(), opened = [];
  let revision = 1, reads = 0, turn = 0, holdDelivery = false;
  const listeners = new Set(), backlog = [];
  const shuffled = value => {
    if (Array.isArray(value)) return value.map(shuffled);
    if (!value || typeof value !== 'object') return value;
    const keys = Object.keys(value).sort(), shift = turn++ % Math.max(1, keys.length);
    return Object.fromEntries([...keys.slice(shift), ...keys.slice(0, shift)].map(key => [key, shuffled(value[key])]));
  };
  const store = (p, d) => { d === null ? documents.delete(p) : documents.set(p, structuredClone(d)); versions.set(p, ++revision); };
  const snapshot = p => { const data = documents.get(p), copy = data && structuredClone(data); return { exists: !!data, data: () => shuffled(copy), updateTime: versions.get(p) }; };
  const announce = () => {
    const snap = snapshot('system/database');
    for (const fn of listeners) holdDelivery ? backlog.push(() => fn(snap)) : queueMicrotask(() => fn(snap));
  };
  const ref = p => ({
    path: p,
    get: async () => { reads++; await pause(20); return snapshot(p); },
    collection: key => ({
      doc: id => ref(`${p}/${key}/${id}`),
      get: async () => {
        await pause(3);
        const docs = [...documents.keys()].filter(k => k.startsWith(`${p}/${key}/`)).map(snapshot);
        reads += Math.max(1, docs.length);
        return { docs };
      },
      listDocuments: async () => [],
    }),
    onSnapshot: fn => { listeners.add(fn); const first = snapshot(p); queueMicrotask(() => fn(first)); return () => listeners.delete(fn); },
    set: async data => { store(p, data); if (p === 'system/database') announce(); return { writeTime: versions.get(p) }; },
  });
  globalThis.__mirasReadsCloud = { doc: ref, batch: () => {
    const operations = [];
    return {
      set: (r, d) => operations.push([r.path, d]),
      update: (r, d, condition) => operations.push([r.path, d, condition.lastUpdateTime]),
      delete: r => operations.push([r.path, null]),
      commit: async () => {
        for (const [p, , expected] of operations) if (expected !== undefined && expected !== versions.get(p)) throw Object.assign(new Error('stale'), { code: 9 });
        for (const [p, d, expected] of operations) store(p, expected === undefined ? d : { ...documents.get(p), ...d });
        announce();
        await pause(1);
        return operations.map(([p]) => ({ writeTime: versions.get(p) }));
      },
    };
  } };

  const initial = {
    students: Array.from({ length: 20 }, (_, i) => ({ id: String(5000 + i), name: `S${i}`, devices: ['d'], enrollments: [] })),
    teachers: [{ id: 't', email: 't@example.test' }], sections: [], joinCodes: [{ code: 'C', studentId: '5000' }], retiredJoinCodes: [],
  };
  const manifest = {};
  for (const [key, value] of Object.entries(initial)) {
    // retiredJoinCodes stands for the entities production still stores without a rev.
    manifest[key] = { chunkCount: 1, ...(key === 'retiredJoinCodes' ? {} : { rev: `r-${key}` }) };
    store(`system/database/entities/${key}`, { payload: JSON.stringify(value) });
  }
  for (const [key, count] of Object.entries(PERDOC)) {
    manifest[key] = { chunkCount: 1, perDoc: true, count, rev: `r-${key}` };
    for (let i = 0; i < count; i++) store(`system/database/perdoc_${key}/${key}${i}`, { d: { id: `${key}${i}`, timestamp: new Date(1e12 + i).toISOString() } });
  }
  store('system/database', { storageFormat: 'entity-json-v3', entityKeys: Object.keys(manifest), entityManifest: manifest, lastUpdated: 100, revisionStamp: 100, contentCounts: { students: 20 } });
  const wholeDatabase = documents.size + 1; // the empty examSessions query is billed as one read

  const student = (db, id) => db.getStudents().find(item => item.id === id);
  const save = async (db, id, patch) => { db.updateStudent(id, patch); await db.persist(); await db.waitForMutationSync(db.getMutationVersion()); };
  const cost = async work => { const before = reads; await work(); await pause(200); return reads - before; };
  try {
    fs.writeFileSync(path.join(sandbox, 'firebase-applet-config.json'), JSON.stringify({ projectId: 'test-only', firestoreDatabaseId: 'test-only' }));
    const bundled = await build({ entryPoints: [path.join(root, 'src/server/db.ts')], bundle: true, platform: 'node', format: 'cjs', packages: 'external', write: false, plugins: [{ name: 'fake-firestore', setup(builder) {
      builder.onResolve({ filter: /^firebase-admin\/(app|firestore|storage)$/ }, args => ({ path: args.path, namespace: 'fake' }));
      builder.onLoad({ filter: /.*/, namespace: 'fake' }, args => ({ contents: args.path.endsWith('/app')
        ? 'export const applicationDefault=()=>({}); export const getApps=()=>[]; export const initializeApp=()=>({});'
        : args.path.endsWith('/firestore') ? 'export const getFirestore=()=>globalThis.__mirasReadsCloud;'
        : 'export const getStorage=()=>({bucket:()=>({})});' }));
    } }] });
    process.chdir(sandbox);
    const boot = async name => {
      const module = new Module(path.join(root, 'tests', `${name}.cjs`));
      module.filename = path.join(root, 'tests', `${name}.cjs`); module.paths = Module._nodeModulePaths(path.join(root, 'tests'));
      module._compile(bundled.outputFiles[0].text, module.filename);
      const db = module.exports.dbInstance; opened.push(db);
      await db.initialSyncPromise;
      return db;
    };

    let active, idle;
    assert.equal(await cost(async () => { active = await boot('reads-active'); }), wholeDatabase, 'a boot reads the database once, not twice');
    idle = await boot('reads-idle'); await pause(80);

    // The first save after deploying also creates the entities missing from this seed.
    await save(active, '5001', { name: 'first' }); await pause(120);

    // One progress save in one instance: the other re-reads the students entity only.
    const one = await cost(() => save(active, '5001', { encyclopediaProgress: { page: 1 } }));
    assert.deepEqual(student(idle, '5001').encyclopediaProgress, { page: 1 });
    assert.ok(one <= 2, `one save cost ${one} reads of ${wholeDatabase}`);

    // A frozen instance wakes to twenty queued snapshots and ends on the newest state.
    const burst = await cost(async () => {
      holdDelivery = true;
      for (let i = 0; i < 20; i++) await save(active, '5002', { devices: [`device-${i}`] });
      holdDelivery = false;
      for (const deliver of backlog.splice(0)) { deliver(); await new Promise(resolve => setImmediate(resolve)); }
    });
    assert.deepEqual(student(idle, '5002').devices, ['device-19'], 'device state follows the other instance');
    assert.ok(burst <= 10, `a backlog of twenty saves cost ${burst} reads`);

    // Console/script edits keep the entity revisions; they must still be read and shown.
    const edited = [{ ...student(active, '5001'), name: 'External edit' }, ...active.getStudents().filter(item => item.id !== '5001')];
    store('system/database/entities/students', { ...documents.get('system/database/entities/students'), payload: JSON.stringify(edited) });
    store('system/database/perdoc_errorReports/errorReports0', { d: { id: 'errorReports0', timestamp: new Date(1e12).toISOString(), message: 'external' } });
    store('system/database', { ...documents.get('system/database'), lastUpdated: Date.now() + 10_000 });
    announce(); await pause(250);
    for (const db of [active, idle]) {
      assert.equal(student(db, '5001').name, 'External edit');
      assert.equal(db.getErrorReports().find(item => item.id === 'errorReports0').message, 'external');
    }

    // The next save by this server keeps the external edit and is exact again.
    const after = await cost(() => save(active, '5003', { name: 'after' }));
    assert.equal(student(idle, '5003').name, 'after');
    assert.equal(student(idle, '5001').name, 'External edit');
    assert.ok(after <= 2, `the save after an external edit cost ${after} reads`);
  } finally {
    for (const db of opened) { clearTimeout(db.persistTimeout); clearTimeout(db.localSaveDelayTimer); clearImmediate(db.localSaveTimer); db.pendingFSSync = false; db.dirtyLocal = false; db.cloudUnsubscribe?.(); }
    process.chdir(root); delete globalThis.__mirasReadsCloud; fs.rmSync(sandbox, { recursive: true, force: true });
  }
});
