'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Runs www/menu.js against a stand-in page and returns where it put a 240 px menu.
function place(viewWidth, data) {
  let render;
  const pop = { style: {}, offsetWidth: 240 };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'www', 'menu.js'), 'utf8'), {
    innerWidth: viewWidth,
    document: { getElementById: () => pop, documentElement: { setAttribute() {} }, addEventListener() {} },
    toolmenu: { onRender: (cb) => { render = cb; }, onClear() {}, ready() {} },
    addEventListener() {},
    requestAnimationFrame() {},
    setTimeout() {},
  });
  render({ kind: 'more', html: '', bottom: 50, ...data });
  return parseFloat(pop.style.left);
}

test('a menu opens under its button even while the menu view still has its old size', () => {
  assert.strictEqual(place(1151, { right: 1400, width: 1536 }), 1160);
});

test('a menu stays inside the window', () => {
  assert.strictEqual(place(1536, { right: 1536, width: 1536 }), 1288);
  assert.strictEqual(place(1536, { right: 100, width: 1536 }), 8);
});
