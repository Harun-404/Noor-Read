'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStore } = require('../src/store');
const { parseDefinition } = require('../src/dict');

test('a damaged copies.json is kept aside and copying carries on', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nr-copies-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const data = path.join(root, 'data'), lib = path.join(root, 'lib'), file = path.join(root, 'a.pdf');
  fs.mkdirSync(data);
  fs.writeFileSync(file, '%PDF-1.4 x');
  for (const damaged of ['{"trunc', 'null', '{"k":null}']) {
    fs.writeFileSync(path.join(data, 'copies.json'), damaged);
    const store = createStore(data, { defaultDir: lib });
    assert.strictEqual(await store.importPdf(file), path.join(lib, 'a.pdf'));
    assert.strictEqual(fs.readFileSync(path.join(data, 'copies.json.corrupt'), 'utf8'), damaged);
  }
});

test('the Cambridge front page text is not returned as a definition', () => {
  const html = '<meta name="description" content="Cambridge Dictionary - English dictionary, English-Spanish translation and British &amp; American English audio pronunciation">';
  assert.strictEqual(parseDefinition(html, 'asdfgh', 'cambridge', 'u'), null);
});
