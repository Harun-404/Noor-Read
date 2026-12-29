// Library > Words: every word you looked up, how often, where, and the Markdown export.
// app.mjs hands in what it needs; nothing here touches the PDF itself.
export function createWords(app) {
  const { call, esc, status } = app;
  const JUMP = 'nr-words-jump';
  let openKey = '', list = [], token = 0;

  /* ---- recording ---- */
  // Where the word is, read before the popup covers it.
  function locate(cx, cy) {
    const sel = getSelection();
    let range = sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
    let node = range ? range.startContainer : document.elementFromPoint(cx, cy + 4);
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    const page = el && el.closest('.page');
    if (!page || !app.docId()) return null;
    const box = (range || el).getBoundingClientRect(), p = page.getBoundingClientRect();
    const frac = (v) => Math.round(Math.max(0, Math.min(1, v)) * 1e4) / 1e4;
    // the words around it, taken from the neighbouring pieces of the text layer
    const span = el.closest('span') || el, parts = [];
    let a = span; for (let i = 0; i < 2 && a.previousElementSibling; i++) a = a.previousElementSibling;
    for (let i = 0; a && i < 5; i++, a = a.nextElementSibling) parts.push(a.textContent);
    return { id: app.docId(), name: app.docName(), page: +page.dataset.i, ctx: parts.join(' ').replace(/\s+/g, ' ').trim(),
      rect: [frac((box.left - p.left) / p.width), frac((box.top - p.top) / p.height), frac(box.width / p.width), frac(box.height / p.height)] };
  }
  function record(word, at, j) {
    if (!at) return;
    call('/api/words', { method: 'POST', body: JSON.stringify({ add: { ...at, word, defs: j.definitions, source: j.source } }) }).catch(() => {});
  }

  /* ---- jumping to a word ---- */
  // The PDF may open here or in another tab, so the wish is left in localStorage for whichever page shows that PDF.
  function tryJump() {
    let w; try { w = JSON.parse(localStorage.getItem(JUMP)); } catch { return; }
    if (!w || Date.now() - w.at > 15000 || w.id !== app.docId()) return;
    const page = document.querySelectorAll('.page')[w.page];
    if (!page) return;
    localStorage.removeItem(JUMP);
    const [x, y, wd, h] = w.rect || [0, 0, 1, 0.05];
    const mark = Object.assign(document.createElement('div'), { className: 'wordFlash' });
    Object.assign(mark.style, { left: x * 100 + '%', top: y * 100 + '%', width: wd * 100 + '%', height: h * 100 + '%' });
    page.append(mark);
    mark.scrollIntoView({ block: 'center' });
    setTimeout(() => mark.remove(), 3500);
  }
  addEventListener('storage', (e) => { if (e.key === JUMP && e.newValue) setTimeout(tryJump, 500); });

  async function openAt(place) {
    const lib = app.library();
    const entry = lib.find((e) => e.id === place.id && e.exists) || lib.find((e) => e.name === place.name && e.exists);
    if (!entry) { status('That PDF is no longer on your bookshelf', 'bad'); return; }
    localStorage.setItem(JUMP, JSON.stringify({ ...place, id: entry.id, at: Date.now() }));
    await app.open(entry);
    setTimeout(tryJump, 500);
  }

  /* ---- export ---- */
  const md = (s) => String(s).replace(/\s+/g, ' ').replace(/[\\`*_[\]<>#|]/g, '\\$&');
  function toMarkdown(words, full) {
    const abc = [...words].sort((a, b) => a.word.localeCompare(b.word));
    const head = `# My words\n\n${abc.length} ${abc.length === 1 ? 'word' : 'words'} · exported ${new Date().toLocaleDateString()}\n\n`;
    if (!full) return head + abc.map((w) => `- ${md(w.word)}`).join('\n') + '\n';
    return head + abc.map((w) => {
      const defs = w.defs.map((d, i) => `${i + 1}. ${md(d)}`).join('\n');
      const where = [...new Set(w.places.map((p) => `${md(p.name)}, page ${p.page + 1}`))].join('; ');
      return `## ${md(w.word)}\n\n${defs}\n\n*Looked up ${w.n} ${w.n === 1 ? 'time' : 'times'} · ${where}*\n`;
    }).join('\n');
  }
  function download(full, keys) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toMarkdown(keys ? list.filter((w) => keys.includes(w.key)) : list, full)], { type: 'text/markdown' }));
    a.download = full ? 'words-with-definitions.md' : 'words.md';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  /* ---- removing ---- */
  const names = (keys) => list.filter((w) => keys.includes(w.key)).map((w) => w.word);
  async function remove(keys) {
    try { const r = await call('/api/words', { method: 'POST', body: JSON.stringify({ remove: keys }) }); if (!r.ok) throw new Error(r.status); return true; }
    catch { status('Could not delete', 'bad'); return false; }
  }

  /* ---- sorting ---- */
  const abc = (a, b) => a.word.localeCompare(b.word);
  const newest = (a, b) => b.last - a.last;
  const latest = (w) => w.places.reduce((best, p) => (!best || p.at > best.at ? p : best), null) || { name: '', page: 0 };   // where it was looked up last
  const SORTS = [
    ['recent', 'Most recent', newest],
    ['oldest', 'Oldest', (a, b) => a.last - b.last],
    ['most', 'Most looked up', (a, b) => b.n - a.n || newest(a, b)],
    ['least', 'Least looked up', (a, b) => a.n - b.n || newest(a, b)],
    ['abc', 'A to Z', abc],
    ['zyx', 'Z to A', (a, b) => abc(b, a)],
    ['book', 'By book', newest],
  ];
  const sortNow = () => (SORTS.some((s) => s[0] === app.sort()) ? app.sort() : 'recent');
  // [heading, words] pairs. Only "By book" has headings: books by latest lookup, the words inside each in page order.
  function arrange(found) {
    const id = sortNow(), sorted = [...found].sort(SORTS.find((s) => s[0] === id)[2]);
    if (id !== 'book') return [['', sorted]];
    const books = new Map();
    for (const w of sorted) { const name = latest(w).name; if (!books.has(name)) books.set(name, []); books.get(name).push(w); }
    return [...books].map(([name, ws]) => [name || 'Unknown PDF', ws.sort((a, b) => latest(a).page - latest(b).page || abc(a, b))]);
  }

  /* ---- the view ---- */
  const heat = (n) => n >= 5 ? '#ff8fa3' : n >= 3 ? '#ffc46b' : n === 2 ? '#6fdcb0' : '#7cc4ff';
  const BOOK = ['#ffc46b', '#6fdcb0', '#7cc4ff', '#b69df8', '#ff8fa3'];
  const bookColor = (name) => BOOK[[...String(name)].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 0) % BOOK.length];
  const when = (t) => {
    const d = new Date(t), y = new Date(); y.setDate(y.getDate() - 1);
    if (d.toDateString() === new Date().toDateString()) return 'Today';
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
  };
  // escape first, piece by piece, so the highlight can never let markup through
  const markWord = (ctx, word) => String(ctx || '').split(new RegExp(`(${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'))
    .map((s, i) => i % 2 ? `<mark>${esc(s)}</mark>` : esc(s)).join('');
  const stat = (v, label, c) => `<div class="wordStat" style="--c:${c}"><b>${v}</b><span>${label}</span></div>`;
  const sortMenu = () => `<select class="wordChip wordSort" aria-label="Sort words"><button><em>Sort:</em><selectedcontent></selectedcontent></button>${SORTS.map(([v, t]) => `<option value="${v}"${v === sortNow() ? ' selected' : ''}>${t}</option>`).join('')}</select>`;

  async function draw(el, query) {
    const mine = ++token;
    try { const r = await call('/api/words'); if (!r.ok) throw new Error(r.status); list = (await r.json()).words; }
    catch { if (mine === token && app.showing()) el.innerHTML = '<p class="wordNone">Could not read your words.</p>'; return; }
    if (mine !== token || !app.showing()) return;
    const q = query.trim().toLowerCase();
    const shown = list.filter((w) => w.key.includes(q)), sel = app.selected();
    for (const k of [...sel]) if (!list.some((w) => w.key === k)) sel.delete(k);   // deleted here or in another window
    app.selChanged();
    app.count(shown.length);
    const item = (w) => `<section class="wordItem${w.key === openKey ? ' open' : ''}${sel.has(w.key) ? ' sel' : ''}" data-k="${esc(w.key)}" style="--c:${heat(w.n)}">
        <button class="wordHead" aria-expanded="${w.key === openKey}"><i>${w.n}×</i><b>${esc(w.word)}</b><span>${when(w.last)}</span></button>
        ${w.key !== openKey ? '' : `<div class="wordBody"><ol>${w.defs.map((d) => `<li>${esc(d)}</li>`).join('')}</ol>
          ${w.places.map((p, i) => `<div class="wordPlace" style="--c:${bookColor(p.name)}"><em></em><div><b>${esc(p.name)}</b>, page ${p.page + 1}${p.n > 1 ? ` (${p.n}×)` : ''}<small>${markWord(p.ctx, w.word)}</small></div><button data-p="${i}">Open here</button></div>`).join('')}
          <button class="wordChip wordDel">Delete this word</button></div>`}
      </section>`;
    if (!list.length) { el.innerHTML = '<p class="wordNone">No words yet. Look a word up while reading (select it and press Ctrl) and it will appear here.</p>'; return; }
    el.innerHTML = `<div class="wordStats">${stat(list.length, list.length === 1 ? 'word saved' : 'words saved', '#b69df8')}${stat(list.reduce((t, w) => t + w.n, 0), 'lookups', '#7cc4ff')}${stat(list.filter((w) => w.n >= 5).length, 'checked 5 times or more', '#ff8fa3')}</div>
      <div class="wordBar">${sortMenu()}<button class="wordChip" data-x="select">Select</button><span></span>
      <button class="wordChip" data-x="words">Export words (.md)</button><button class="wordChip" data-x="full">Export with definitions (.md)</button></div>`
      + (shown.length ? '' : '<p class="wordNone">No word matches your search.</p>')
      + arrange(shown).map(([book, ws]) => (book ? `<h2 class="wordGroup" style="--c:${bookColor(book)}"><em></em>${esc(book)}<small>${ws.length}</small></h2>` : '') + ws.map(item).join('')).join('');
    const menu = el.querySelector('.wordSort');
    menu.onchange = async () => { app.setSort(menu.value); await draw(el, query); el.querySelector('.wordSort')?.focus({ preventScroll: true }); };
    el.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => (b.dataset.x === 'select' ? app.startSel() : download(b.dataset.x === 'full')); });
    el.querySelectorAll('.wordItem').forEach((s) => {
      const w = list.find((x) => x.key === s.dataset.k);
      s.querySelector('.wordHead').onclick = (ev) => {
        if (app.selecting() || ev.ctrlKey || ev.metaKey) { if (!app.selecting()) app.startSel(); app.toggleSel(w.key); return; }
        openKey = openKey === w.key ? '' : w.key; draw(el, query);
      };
      s.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => openAt(w.places[+b.dataset.p]); });
      const del = s.querySelector('.wordDel');
      if (del) del.onclick = async () => {
        if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Click again to delete'; return; }
        await call('/api/words', { method: 'POST', body: JSON.stringify({ remove: w.key }) }).catch(() => status('Could not delete', 'bad'));
        draw(el, query);
      };
    });
  }
  return { locate, record, tryJump, draw, toMarkdown, download, names, remove };
}
