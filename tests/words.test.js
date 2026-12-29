'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore } = require('../src/store');

test('words: counts lookups, ignores an instant repeat, keeps places, removes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nr-words-'));
  const { words } = createStore(dir);
  const a = { word: 'Salient', id: '1', name: 'a.pdf', page: 0, rect: [0.1, 0.2, 0.1, 0.02], defs: ['most noticeable'] };
  await Promise.all([words.add(a), words.add(a), words.add({ ...a, word: 'salient', page: 3 })]);
  const [w] = await words.read();
  assert.equal(w.n, 2);
  assert.equal(w.places.length, 2);
  assert.deepEqual(w.defs, ['most noticeable']);
  await words.remove('salient');
  assert.deepEqual(await words.read(), []);
  for (const word of ['one', 'two', 'three']) await words.add({ ...a, word });
  await words.remove(['one', 'three']);
  assert.deepEqual((await words.read()).map((x) => x.key), ['two']);
  fs.rmSync(dir, { recursive: true, force: true });
});
