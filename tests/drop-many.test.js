// Several PDFs dropped at once go on the bookshelf without being opened.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createStore } = require('../src/store');
const { createServer } = require('../src/server');

const PDF = '%PDF-1.4\n%%EOF\n';

test('10 PDFs are all added, none is opened, repeats and non-PDFs are reported', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nr-many-'));
  const store = createStore(path.join(d, 'data'));
  const logger = { log() {}, dbg() {}, dbgOn: false, logDir: d };
  const server = createServer({ store, logger, dict: {}, wwwRoot: path.join(__dirname, '..', 'www'), version: 't', hooks: {} });
  await server.listen();
  const s = server.newSession();
  const post = (url, body) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, path: url, method: 'POST', headers: { 'x-token': s.token } }, (res) => {
      let out = ''; res.on('data', (c) => { out += c; }); res.on('end', () => resolve({ status: res.statusCode, body: out }));
    });
    req.on('error', reject); req.end(body);
  });
  try {
    const paths = Array.from({ length: 10 }, (_, i) => { const f = path.join(d, `book ${i}.pdf`); fs.writeFileSync(f, PDF); return f; });
    const fake = path.join(d, 'fake.pdf'); fs.writeFileSync(fake, 'not a pdf');
    let r = await post('/api/add', JSON.stringify({ paths: [...paths, fake] }));
    assert.deepEqual(JSON.parse(r.body), { added: 10, already: 0, failed: 1 });
    let lib = await store.libJson(s.cur);
    assert.equal(lib.length, 10);
    assert.ok(lib.every((e) => e.opened === 0 && e.count === 0 && e.added > 0 && e.exists));
    assert.equal(s.cur, null, 'nothing was opened');

    r = await post('/api/add', JSON.stringify({ paths }));
    assert.deepEqual(JSON.parse(r.body), { added: 0, already: 10, failed: 0 });

    r = await post('/api/add?name=copy.pdf', PDF + '% another file');   // no real path: a copy is kept
    assert.deepEqual(JSON.parse(r.body), { added: 1, already: 0, failed: 0 });
    assert.equal(s.cur, null);

    await store.addRecent(paths[0]);   // opening an added book later counts as its first open
    lib = await store.libJson(null);
    assert.equal(lib.find((e) => e.name === 'book 0.pdf').count, 1);
    assert.equal((await post('/api/add', 'nonsense')).status, 400);
  } finally {
    await server.close();
    fs.rmSync(d, { recursive: true, force: true });
  }
});
