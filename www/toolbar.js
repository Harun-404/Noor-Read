'use strict';
// The shared toolbar's layouts (Settings > Reading > Toolbar). Nothing is ever removed from the mirrored toolbar: folding only hides buttons with a
// class, and a menu row or swatch clicks the hidden original, so the pane still does all the work (see chrome.js).
window.toolbarFold = (bar, relay) => {
  const $ = (s) => document.querySelector(s);
  const pop = document.createElement('div');   // the menu's content is put together here; menu.html draws it
  // What each step folds. Adaptive walks down this list only as far as the window needs.
  const STEPS = ['f-actions', 'f-status', 'f-colors', 'f-extra', 'f-tools', 'f-zoom', 'f-tight'];
  const FIXED = { full: [], menu: ['f-actions', 'f-dark'], compact: ['f-actions', 'f-dark', 'f-status', 'f-colors'] };
  const ALL = [...STEPS, 'f-dark'];
  let kind = null, opener = null, wasWidth = innerWidth, sent = '';

  const mode = () => ['full', 'menu', 'compact'].find((m) => document.body.classList.contains('tb-' + m)) || 'adaptive';
  const set = (list) => ALL.forEach((c) => bar.classList.toggle(c, list.includes(c)));
  function overflows() {   // does anything reach past the room left of the window buttons?
    const limit = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight);
    return [...bar.children].some((n) => n.offsetWidth && n.getBoundingClientRect().right > limit + 0.5);
  }
  function fold() {
    const m = mode();
    if (m !== 'adaptive') return set(FIXED[m]);
    bar.classList.add('measure');   // one row, nothing squeezed: only then can it be seen not to fit
    const on = [];
    set(on);
    for (const step of STEPS) {
      if (!overflows()) break;
      on.push(step); if (step === 'f-extra') on.push('f-dark');
      set(on);
    }
    bar.classList.remove('measure');
  }

  /* ---- menus ---- */
  const shown = (n) => !!n && n.offsetWidth > 0;
  const make = (tag, props) => Object.assign(document.createElement(tag), props);
  const icon = (btn) => { const s = btn && btn.querySelector('svg'); return s ? s.cloneNode(true) : make('span', { className: 'tbNoIcon' }); };
  const SAVE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 3v5h8V3M7 21v-7h10v7"/></svg>';
  function row(src, label, keys, ic) {
    const b = make('button', { className: 'tbRow' + (src.classList.contains('on') ? ' on' : ''), disabled: src.disabled });
    b.setAttribute('role', 'menuitem');
    const i = make('i'); i.append(ic || icon(src));
    b.append(i, make('span', { textContent: label }), make('kbd', { textContent: keys || '' }));
    b.onclick = (e) => { e.stopPropagation(); act(src); };
    return b;
  }
  function act(src) {
    const r = opener.getBoundingClientRect();   // Page colours and Settings open next to the button that was used
    const panel = src.id === 'toneBtn' || src.id === 'gear';
    close();
    relay(src, { t: 'click', focus: true, ...(panel && { x: r.right, y: r.bottom }) });
  }
  function moreRows() {
    const items = [
      ['#open', 'Open PDF…', 'Ctrl+O'], ['#save', 'Save', 'Ctrl+S', SAVE_ICON], ['#print', 'Print', 'Ctrl+P'], null,
      ['#pagesBtn', 'Page previews', 'F4'], ['#hideBtn', 'Hide my marks', ''], ['#flagBtn', 'Flag for review', 'F'], null,
      ['#toneBtn', 'Page colours', '', 'Aa'], ['#dark', 'Dark reading mode', 'Ctrl+D'], ['#gear', 'Settings', 'Ctrl+,'],
    ];
    const out = [];
    for (const it of items) {
      if (!it) { if (out.length && out[out.length - 1].tagName !== 'HR') out.push(make('hr')); continue; }
      const [sel, label, keys, ic] = it, src = bar.querySelector(sel);
      if (!src || shown(src)) continue;   // still on the toolbar
      let pic; if (ic === 'Aa') pic = make('b', { textContent: 'Aa' }); else if (ic) { const t = make('template', { innerHTML: ic }); pic = t.content.firstChild; }
      const name = sel === '#hideBtn' && src.classList.contains('on') ? 'Show my marks' : label;
      out.push(row(src, name, keys, pic));
    }
    return out;
  }
  function toolRows() {
    return [...bar.querySelectorAll('#tools .b')].map((b) => {
      const [name, keys] = [b.title.split(' – ')[0].split(' (')[0], (/\((Ctrl\+\d)/.exec(b.title) || [])[1]];
      return row(b, name, keys);
    });
  }
  function colorRows() {
    const wrap = make('div', { className: 'tbColors' });
    bar.querySelectorAll('#swatches > *').forEach((src) => {
      const c = src.cloneNode(true); c.removeAttribute('id'); c.classList.remove('pop');
      if (src.tagName === 'INPUT') {
        c.value = src.value; c.setAttribute('value', src.value);
        c.onchange = () => { close(); relay(src, { t: 'change', value: c.value, focus: true }); };
      } else {
        c.onclick = (e) => { e.stopPropagation(); close(); relay(src, { t: 'click', focus: true }); };
        c.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); relay(src, { t: 'contextmenu' }); };
      }
      wrap.append(c);
    });
    const src = bar.querySelector('#range'), r = make('input', { type: 'range', min: src.min, max: src.max, step: src.step || 1, disabled: src.disabled });
    r.value = src.value; r.setAttribute('value', src.value);
    r.oninput = () => relay(src, { t: 'input', value: r.value });
    r.onchange = () => { relay(src, { t: 'change', value: r.value }); };
    const size = make('label', { className: 'tbSize' }); size.append(make('span', { textContent: 'Size' }), r);
    return [wrap, size];
  }
  function draw() {
    pop.replaceChildren(...(kind === 'more' ? moreRows() : kind === 'tools' ? toolRows() : colorRows()));
    pop.querySelectorAll('button,input').forEach((n, k) => { n.dataset.k = k; });
    const r = opener.getBoundingClientRect();
    const data = { kind, html: pop.innerHTML, right: r.right, bottom: r.bottom, width: innerWidth, rootStyle: document.documentElement.getAttribute('style') || '' };
    const j = JSON.stringify(data);
    if (j !== sent) { sent = j; toolmenu.show(data); }
  }
  function open(k, btn) { kind = k; opener = btn; sent = ''; draw(); }
  function forget() { kind = null; sent = ''; pop.replaceChildren(); }
  function close() { if (kind) { forget(); toolmenu.hide(); } }
  toolmenu.onClosed(forget);
  toolmenu.onEvent((m) => {   // something was picked or moved in the menu: do what that control does
    const n = m && pop.querySelector(`[data-k="${Number(m.k)}"]`); if (!n || !kind) return;
    const e = { stopPropagation() {}, preventDefault() {} };
    if (m.type === 'click') n.onclick?.(e);
    else if (m.type === 'contextmenu') n.oncontextmenu?.(e);
    else if (m.type === 'input' || m.type === 'change') { n.value = String(m.value); n['on' + m.type]?.(e); }
  });
  const OPENERS = { moreBtn: 'more', colorBtn: 'colors', toolBtn: 'tools' };
  addEventListener('keydown', (e) => { if (kind && e.key === 'Escape') { close(); splitbar.focusPane(); } });

  return {
    toggle(target) {
      const btn = target.closest && target.closest('#moreBtn,#colorBtn,#toolBtn'); if (!btn) return false;
      const k = OPENERS[btn.id];
      if (kind === k) close(); else open(k, btn);
      return true;
    },
    update() {   // a new copy of the pane's toolbar has arrived
      fold();
      if (!kind) return;
      if (bar.classList.contains('dim') || !shown(opener)) close();
      else draw();
    },
    resize() {
      if (innerWidth === wasWidth) return;
      wasWidth = innerWidth; close(); fold();
    },
  };
};
