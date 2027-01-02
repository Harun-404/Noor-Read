'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStore } = require('../src/store');

test('relinks a moved PDF only when the match is unique, keeping progress', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nr-relink-'));
  const at = (...p) => path.join(root, ...p);
  const put = (f) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '%PDF-1.4'); return f; };
  const store = createStore(at('data'));
  const one = put(at('old', 'one.pdf')), two = put(at('old', 'two.pdf'));
  await store.addBooks([one, two]);
  const id = (await store.readLib()).items[0].id;
  await store.setProgress(id, 7, 20);
  fs.rmSync(at('old'), { recursive: true });
  const moved = put(at('new', 'deep', 'one.pdf'));
  put(at('new', 'a', 'two.pdf')); put(at('new', 'b', 'two.pdf'));
  assert.strictEqual(await store.relinkMissing([at('new')]), 1);
  const { items } = await store.readLib();
  assert.strictEqual(items[0].path, moved);
  assert.strictEqual(items[0].page, 7);
  assert.strictEqual(items[1].path, two);
  fs.rmSync(root, { recursive: true, force: true });
});
