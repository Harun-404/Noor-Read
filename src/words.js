'use strict';
// Lookup history behind Library > Words. Its own file (words.json), so clearing the dictionary cache leaves it alone.
const fs = require('fs');
const fsp = fs.promises;

const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const MAX_PLACES = 100;   // per word; the total count keeps going

function createWords({ file, atomicWrite }) {
  let queue = Promise.resolve();
  const read = async () => {
    let txt;
    try { txt = await fsp.readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
    try { const j = JSON.parse(txt); if (Array.isArray(j.words)) return j.words; } catch {}
    await fsp.copyFile(file, file + '.corrupt');   // keep the damaged file, start a new list
    return [];
  };
  // one change at a time, so two panes cannot undo each other
  const change = (fn) => {
    const run = queue.then(async () => { const words = fn(await read()); await atomicWrite(file, JSON.stringify({ words })); });
    queue = run.catch(() => {});
    return run;
  };

  function add(a) {
    const word = str(a.word, 60).trim(), key = word.toLowerCase();
    if (!word) return Promise.resolve();
    return change((words) => {
      let w = words.find((x) => x.key === key);
      if (!w) words.push(w = { key, word, n: 0, last: 0, defs: [], places: [] });
      const now = Date.now(), rect = Array.isArray(a.rect) && a.rect.length === 4 && a.rect.every(Number.isFinite) ? a.rect : null;
      const page = Math.max(0, Math.floor(+a.page) || 0), id = str(a.id, 200);
      let p = w.places.find((x) => x.id === id && x.page === page && JSON.stringify(x.rect) === JSON.stringify(rect));
      if (p && now - p.at < 10000) return words;   // the same lookup again straight away counts once
      if (!p) { p = { id, page, rect, n: 0 }; w.places.unshift(p); w.places.length = Math.min(w.places.length, MAX_PLACES); }
      p.name = str(a.name, 300); p.ctx = str(a.ctx, 240); p.at = now; p.n++;
      w.n++; w.last = now;
      if (Array.isArray(a.defs) && a.defs.length) { w.defs = a.defs.slice(0, 3).map((d) => str(d, 600)); w.source = str(a.source, 40); }
      return words;
    });
  }
  const remove = (keys) => { const gone = new Set([].concat(keys)); return change((words) => words.filter((w) => !gone.has(w.key))); };
  return { read, add, remove };
}

module.exports = { createWords };
