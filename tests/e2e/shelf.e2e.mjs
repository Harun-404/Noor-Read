// The Library keeps itself current while hidden, and an update touches only what changed.
import { test, expect, _electron as electron } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path'; import os from 'node:os'; import fs from 'node:fs/promises'; import url from 'node:url';
const require = createRequire(import.meta.url);
const PDFLib = require('../../www/lib/pdf-lib.min.js'), { createStore } = require('../../src/store'), { idOf } = require('../../src/util');
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../..');

test('the hidden Library updates itself, one card at a time', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'nr-shelf-')), store = createStore(path.join(home, '.config', 'PDFViewer'));
  const doc = await PDFLib.PDFDocument.create(); doc.addPage([400, 600]); const bytes = await doc.save();
  const items = [];
  for (let i = 0; i < 12; i++) {
    const f = path.join(home, `Book ${i}.pdf`); await fs.writeFile(f, bytes);
    items.push({ id: idOf(f), path: f, name: `Book ${i}.pdf`, opened: Date.now() - i * 36e5, added: Date.now() - i * 36e5, count: 1, tags: [], pages: 1, page: 1 });
  }
  await fs.mkdir(path.dirname(store.paths.lib), { recursive: true });
  await fs.writeFile(store.paths.lib, JSON.stringify({ items }));
  await fs.writeFile(store.paths.guide, '{"dismissed":true}');
  await fs.writeFile(store.paths.settings, '{"keepCopies":false}');   // ids come from paths, so keep the books where they are
  const app = await electron.launch({ args: ['--no-sandbox', path.join(root, 'main.js'), items[0].path], cwd: root,
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config') } });
  const page = (re) => app.windows().find((p) => re.test(p.url()));
  try {
    await expect.poll(() => !!page(/shelf=1/) && !!page(/split=1/), { timeout: 20000 }).toBe(true);
    const shelf = page(/shelf=1/), pdf = page(/split=1/);
    await expect(shelf.locator('#shelves .card')).toHaveCount(12, { timeout: 20000 });
    const card = (i) => `#shelves .card[data-id="${items[i].id}"]`;
    // the closed Library rests under the page and already shows which PDF is open
    await expect(shelf.locator('#shelves .cont')).toContainText(/back to reading/i, { timeout: 20000 });
    await shelf.waitForTimeout(1500);
    await shelf.evaluate(() => document.querySelectorAll('#shelves .card, #shelves .shelf').forEach((el) => { el.dataset.same = '1'; }));
    // a change made while the Library is hidden reaches it without being opened
    await pdf.evaluate(async (id) => {
      const t = new URLSearchParams(location.search).get('t');
      await fetch('/api/status', { method: 'POST', headers: { 'X-Token': t }, body: JSON.stringify({ ids: [id], status: 'done' }) });
    }, items[3].id);
    await expect(shelf.locator(`${card(3)} .cst`)).toHaveText('Finished');
    expect(await shelf.locator(card(3)).getAttribute('data-same')).toBeNull();          // that card was replaced
    expect(await shelf.locator('#shelves .card[data-same]').count()).toBe(11);          // and no other one
    // let the open PDF's cover arrive first: it is a real change of its own
    await expect.poll(async () => (await fs.readdir(store.paths.thumbs).catch(() => [])).length, { timeout: 15000 }).toBeGreaterThan(0);
    await shelf.waitForTimeout(1500);
    // the open PDF was marked while the Library was still closed, so even the first opening changes nothing
    const watch = () => shelf.evaluate(() => { window.__gone = []; window.__mo?.disconnect(); window.__mo = new MutationObserver((m) => { for (const r of m) for (const n of r.removedNodes) if (n.nodeType === 1 && !n.matches('img, .ph')) window.__gone.push(n.className); }); window.__mo.observe(document.querySelector('#shelves'), { childList: true, subtree: true }); });
    await watch();
    await pdf.evaluate(() => window.tabbar.openShelf());
    await expect(shelf.locator('#home')).toBeVisible();
    await shelf.waitForTimeout(1500);
    expect(await shelf.evaluate(() => window.__gone)).toEqual([]);
    await shelf.evaluate(() => document.querySelector('#homeClose').click());
    await shelf.waitForTimeout(1200);
    // opening again shows what is already there: nothing on the shelf is added or removed
    await watch();
    await pdf.evaluate(() => window.tabbar.openShelf());
    await expect(shelf.locator('#home')).toBeVisible();
    await shelf.waitForTimeout(1500);
    expect(await shelf.evaluate(() => window.__gone)).toEqual([]);
  } finally { await app.close().catch(() => {}); }
});
