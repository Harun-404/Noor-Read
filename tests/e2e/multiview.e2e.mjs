// Duplicate views of one PDF. Based on the smoke test (item B11): launches the real Electron app, opens a PDF,
// draws an annotation with real pointer events, saves it with the real Ctrl+S
// path, closes the app, and verifies the mark actually persisted to disk by
// decoding the saved file with the same www/pdf-incremental.mjs parser the unit
// tests use.
//
// Run with: npm run test:e2e
// (separate from `npm test`, which only runs the fast node:test unit suite —
// this one launches a real Electron + Chromium process and is much slower.)
//
// In a headless/CI Linux box with no X server, run it under Xvfb, e.g.:
//   xvfb-run -a npm run test:e2e

import { test, expect, _electron as electron } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import url from 'node:url';

const require = createRequire(import.meta.url);
const PDFLib = require('../../www/lib/pdf-lib.min.js');

const here = path.dirname(url.fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

test('duplicate views take turns editing and no mark is lost', async () => {
  test.setTimeout(90000);
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'nr-mv-')), pdfPath = path.join(home, 'two.pdf');
  const doc = await PDFLib.PDFDocument.create();
  doc.addPage([400, 600]).drawText('two views', { x: 40, y: 500, size: 16 });
  await fs.writeFile(pdfPath, await doc.save());
  // This test is about two views of one file, so library copies are off.
  await fs.mkdir(path.join(home, '.config', 'PDFViewer'), { recursive: true });
  await fs.writeFile(path.join(home, '.config', 'PDFViewer', 'settings.json'), '{"keepCopies":false}');
  const app = await electron.launch({ args: ['--no-sandbox', path.join(repoRoot, 'main.js'), pdfPath], cwd: repoRoot,
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config') } });
  const views = () => app.windows().filter((p) => /[?&]split=1/.test(p.url()));
  const marks = async () => {
    const { unpackPdfForReader } = await import('../../www/pdf-incremental.mjs');
    const u = await unpackPdfForReader(await fs.readFile(pdfPath), false, PDFLib);
    return u.items?.['0']?.length || 0;
  };
  const choose = (page, label) => app.evaluate(({ Menu, ipcMain, webContents }, [url, label]) => {
    Menu.buildFromTemplate = (items) => ({ popup: () => items.find((i) => i.label === label).click() });
    const wc = webContents.getAllWebContents().find((w) => w.getURL() === url);
    ipcMain.emit('tabs:menu', { sender: wc }, new URL(url).searchParams.get('t').slice(0, 12));
  }, [page.url(), label]);
  const draw = async (page, frac, expected) => {
    await app.evaluate(({ webContents, BrowserWindow, ipcMain }, url) => {
      ipcMain.emit('tabs:select', {}, new URL(url).searchParams.get('t').slice(0, 12));   // bring that tab on screen, as a click on it would
      const wc = webContents.getAllWebContents().find((w) => w.getURL() === url);
      BrowserWindow.getAllWindows().forEach((w) => { if (w.contentView.children.some((v) => v.webContents === wc)) w.focus(); });
      wc.focus();
    }, page.url());
    await page.waitForTimeout(800);
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await expect(page.locator('#stext')).not.toHaveText(/View only/, { timeout: 15000 });
    const guide = page.locator('#dismissDefaultGuide');
    if (await guide.isVisible()) await guide.click();
    const armed = () => page.evaluate(() => getComputedStyle(document.querySelector('.page .ink')).pointerEvents !== 'none');
    if (!(await armed())) await page.keyboard.press('Control+2');   // the key toggles the tool
    const box = await page.locator('.page[data-i="0"] .ink').boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * frac);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * frac, { steps: 8 });
    await page.mouse.up();
    await expect.poll(marks, { timeout: 20000 }).toBe(expected);
  };
  try {
    await expect.poll(() => views().length).toBe(1);
    const a = views()[0];
    await expect(a.locator('#stext')).toHaveText(/Autosave/, { timeout: 20000 });
    await a.locator('#dismissDefaultGuide').click();
    await draw(a, 0.1, 1);
    await choose(a, 'Duplicate tab');
    await expect.poll(() => views().length).toBe(2);
    const b = views().find((p) => p !== a);
    await expect(b.locator('.page[data-i="0"] .ink')).toBeAttached({ timeout: 20000 });
    await draw(b, 0.2, 2);
    await draw(a, 0.3, 3);
    await choose(a, 'Duplicate in new window');
    await expect.poll(() => views().length).toBe(3);
    const c = views().find((p) => p !== a && p !== b);
    await expect(c.locator('.page[data-i="0"] .ink')).toBeAttached({ timeout: 20000 });
    await draw(c, 0.4, 4);
    await draw(b, 0.5, 5);
  } finally { await app.close().catch(() => {}); }
});
