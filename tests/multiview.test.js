// One PDF open in two views: the editing turn moves to the view that asks, and only after the editor has stepped down.
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { createServer } = require('../src/server');
const { createStore } = require('../src/store');

test('claim: the turn moves only when the editor lets go, and a stale copy is told to reload', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-')), f = path.join(d, 'a.pdf');
  const body = '%PDF-1.4\n%%EOF\n'; fs.writeFileSync(f, body);
  const rev = crypto.createHash('sha256').update(body).digest('hex');
  let allow = false; const saved = [];
  const server = createServer({ store: createStore(d), logger: { log() {}, dbg() {}, dbgRaw() {} }, dict: {}, version: 't', wwwRoot: d,
    hooks: { handOver: async () => allow, saved: (s) => saved.push(s) } });
  await server.listen();
  try {
    const a = server.newSession(null), b = server.newSession(null);
    await a.setCurrent(f); await b.setCurrent(f);
    const call = async (s, url, o = {}) => fetch(`http://127.0.0.1:${server.port}${url}`, { method: 'POST', ...o, headers: { 'X-Token': s.token, ...o.headers } });
    assert.deepEqual(await (await call(b, `/api/claim?rev=${rev}`)).json(), { ok: false });
    assert.equal(a.hasLock, true);
    const r = await call(a, `/api/save?id=${a.id}&mode=full`, { body: body + '%x\n', headers: { 'X-NoorRead-Revision': rev } });
    assert.equal(r.status, 200); assert.deepEqual(saved, [a]);
    allow = true;
    assert.deepEqual(await (await call(b, `/api/claim?rev=${rev}`)).json(), { ok: true, stale: true });
    assert.equal(a.hasLock, false); assert.equal(b.hasLock, true);
  } finally { server.close(); }
});
