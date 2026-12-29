// Lays out plain typed text as maths on a canvas: fractions, roots, powers, subscripts, sums, symbols.
// The note keeps the typed text; only the drawing changes. A backslash keeps the next character literal (1\/2).
const WORDS = {
  pi: 'π', theta: 'θ', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', lambda: 'λ', mu: 'μ',
  sigma: 'σ', Sigma: 'Σ', phi: 'φ', omega: 'ω', Omega: 'Ω', rho: 'ρ', tau: 'τ', infinity: '∞', inf: '∞',
};
const BIG = { sum: '∑', prod: '∏', int: '∫' };
const OPS = [['<=>', '⇔'], ['<=', '≤'], ['>=', '≥'], ['!=', '≠'], ['+-', '±'], ['->', '→'], ['=>', '⇒'], ['~=', '≈']];
const LETTER = /[A-Za-zΑ-ω]/, DIGIT = /\d/;

/* ----- parsing: text -> nodes ----- */
function parse(s, depth = 0) {
  const out = []; let i = 0;
  const closing = from => { for (let j = from, n = 0; j < s.length; j++) { if (s[j] === '(' || s[j] === '{') n++; else if ((s[j] === ')' || s[j] === '}') && !--n) return j; } return -1; };
  const inner = () => { const e = closing(i); if (e < 0 || depth > 12) return null; const body = parse(s.slice(i + 1, e), depth + 1); i = e + 1; return body; };
  const bare = nodes => nodes.length === 1 && nodes[0].t === 'group' ? nodes[0].body : nodes;   // drop brackets that only did the grouping
  function atom() {
    const c = s[i];
    if (c === '(') { const body = inner(); if (body) return { t: 'group', body }; }
    if (c === '|' && /[^\s|]/.test(s[i + 1] || '') && depth <= 12) {
      const e = s.indexOf('|', i + 1);
      if (e > 0 && !/\s/.test(s[e - 1])) { const body = parse(s.slice(i + 1, e), depth + 1); i = e + 1; return { t: 'group', bars: true, body, val: true }; }
    }
    if (DIGIT.test(c)) { const m = /^\d+(\.\d+)?/.exec(s.slice(i))[0]; i += m.length; return { t: 'txt', v: m, val: true }; }
    if (LETTER.test(c)) {
      const w = /^[A-Za-zΑ-ω]+/.exec(s.slice(i))[0]; i += w.length;
      const n = w === 'root' && /^\[([^\[\]]*)\]/.exec(s.slice(i));   // root[5](32): any index
      if (n) {
        i += n[0].length;
        const body = s[i] === '(' || s[i] === '{' ? inner() : null, a = body || i >= s.length || /\s/.test(s[i]) ? null : atom();
        return { t: 'root', idx: parse(n[1], depth + 1), body: body || (a ? bare([a]) : []), val: true };
      }
      if ((w === 'sqrt' || w === 'cbrt') && i < s.length && !/\s/.test(s[i])) {
        const body = s[i] === '{' ? inner() : null, a = body ? null : atom();
        return { t: 'root', idx: w === 'cbrt' ? [{ t: 'txt', v: '3' }] : [], body: body || bare([a]), val: true };
      }
      if (BIG[w] && /[_^(]/.test(s[i] || '')) return { t: 'big', v: BIG[w] };
      return { t: 'txt', v: WORDS[w] || w, val: !!WORDS[w] || w.length === 1 };
    }
    const op = OPS.find(([a]) => s.startsWith(a, i));
    if (op) { i += op[0].length; return { t: 'txt', v: op[1] }; }
    i++;
    if (c === '\\' && i < s.length) return { t: 'txt', v: s[i++] };
    if (c === '*' && /[\w)π] ?$/.test(s.slice(0, i - 1)) && /^ ?[\w(]/.test(s.slice(i))) return { t: 'txt', v: '×' };
    return { t: 'txt', v: c, val: c === '∞' || c === 'π' };
  }
  function scripted(level = 0) {
    const a = atom(), base = a.t === 'big' || a.t === 'group' || a.t === 'root' || a.val;
    while (base && (s[i] === '^' || s[i] === '_')) {
      const key = s[i] === '^' ? 'sup' : 'sub';
      if (a[key]) break;
      if (key === 'sub' && !/^_(\d|[({]|[A-Za-z](?![A-Za-z]))/.test(s.slice(i))) break;   // leave file_names alone
      if (i + 1 >= s.length || /\s/.test(s[i + 1])) break;
      i++;
      let body = s[i] === '{' ? inner() : null;
      if (!body) { const sign = s[i] === '-' ? [{ t: 'txt', v: '−' }] : []; if (sign.length) i++; body = sign.concat(i < s.length ? bare([key === 'sup' && level < 12 ? scripted(level + 1) : atom()]) : []); }   // 2^2^2 is a tower
      a[key] = body;
    }
    return a;
  }
  // a "term" is a run of values written together, such as 2pi or 3x^2: the unit a fraction bar takes
  function term() {
    const t = [];
    while (i < s.length) {
      const at = i, a = scripted();
      if (!(a.val || a.t === 'group')) { i = at; break; }
      t.push(a);
    }
    return t;
  }
  while (i < s.length) {
    const num = term();
    if (!num.length) { out.push(scripted()); continue; }
    if (s[i] !== '/') { out.push(...num); continue; }
    const at = i; i++;
    const den = term();
    if (!den.length) { out.push(...num); i = at; continue; }
    if (s[i] === '/') {   // 12/05/2026 and a/b/c stay as typed
      out.push(...num, { t: 'txt', v: '/' }, ...den);
      while (s[i] === '/') { i++; out.push({ t: 'txt', v: '/' }, ...term()); }
      continue;
    }
    out.push({ t: 'frac', num: bare(num), den: bare(den), val: true });
  }
  return out;
}
const isMath = n => n.t === 'frac' || n.t === 'root' || n.t === 'big' || !!n.sup || !!n.sub || (n.t === 'group' && n.body.some(isMath));

/* ----- layout: nodes -> boxes { w, a (above the baseline), d (below), draw(x, baseline) } ----- */
function row(g, nodes, px, font) {
  const boxes = []; let run = '';
  const flush = () => { if (run) { boxes.push(text(g, run, px, font)); run = ''; } };
  for (const n of nodes) { if (n.t === 'txt' && !n.sup && !n.sub) run += n.v; else { flush(); boxes.push(box(g, n, px, font)); } }
  flush();
  return join(boxes);
}
const join = boxes => ({
  w: boxes.reduce((t, b) => t + b.w, 0), a: Math.max(0, ...boxes.map(b => b.a)), d: Math.max(0, ...boxes.map(b => b.d)),
  draw(x, y) { for (const b of boxes) { b.draw(x, y); x += b.w; } },
});
function text(g, v, px, font) {
  g.font = `${px}px ${font}`;
  return { w: g.measureText(v).width, a: px * .76, d: px * .24, draw(x, y) { g.font = `${px}px ${font}`; g.fillText(v, x, y); } };
}
const stroke = (g, px, pts) => { g.save(); g.strokeStyle = g.fillStyle; g.lineWidth = px * .065; g.lineJoin = 'round'; g.beginPath(); pts(); g.stroke(); g.restore(); };
function box(g, n, px, font) {
  let b;
  if (n.t === 'frac') {
    const k = px * .85, p = row(g, n.num, k, font), q = row(g, n.den, k, font);
    const w = Math.max(p.w, q.w) + px * .3, axis = px * .3, gap = px * .12;
    b = { w: w + px * .12, a: axis + gap + p.d + p.a, d: -axis + gap + q.a + q.d, draw(x, y) {
      x += px * .06;
      p.draw(x + (w - p.w) / 2, y - axis - gap - p.d); q.draw(x + (w - q.w) / 2, y - axis + gap + q.a);
      stroke(g, px, () => { g.moveTo(x, y - axis); g.lineTo(x + w, y - axis); });
    } };
  } else if (n.t === 'root') {
    const r = row(g, n.body.length ? n.body : [{ t: 'txt', v: '□' }], px, font), idx = n.idx.length ? row(g, n.idx, px * .5, font) : null;
    const lead = Math.max(0, (idx?.w || 0) - px * .28), sign = px * .55, top = r.a + px * .14;
    b = { w: lead + sign + r.w + px * .12, a: top + px * .06, d: r.d, draw(x, y) {
      idx?.draw(x, y - top * .55); x += lead; r.draw(x + sign, y);
      stroke(g, px, () => { g.moveTo(x + px * .04, y - px * .28); g.lineTo(x + px * .14, y - px * .33); g.lineTo(x + px * .27, y + r.d - px * .08); g.lineTo(x + sign - px * .06, y - top); g.lineTo(x + sign + r.w + px * .06, y - top); });
    } };
  } else if (n.t === 'group') {
    const r = row(g, n.body, px, font), tall = Math.max(1, (r.a + r.d) / px);
    if (tall < 1.2) b = join([text(g, n.bars ? '|' : '(', px, font), r, text(g, n.bars ? '|' : ')', px, font)]);
    else {
      const side = px * .32, mid = (r.a - r.d) / 2, half = (r.a + r.d) / 2;
      const paren = (x, y, dir) => stroke(g, px, () => { g.moveTo(x, y - mid - half); if (n.bars) g.lineTo(x, y - mid + half); else g.quadraticCurveTo(x - dir * side * 1.2, y - mid, x, y - mid + half); });
      b = { w: r.w + side * 2, a: r.a, d: r.d, draw(x, y) { paren(x + side * .8, y, 1); r.draw(x + side, y); paren(x + side + r.w + side * .2, y, -1); } };
    }
  } else if (n.t === 'big') {
    const sym = text(g, n.v, px * 1.5, font), lo = n.sub && row(g, n.sub, px * .65, font), hi = n.sup && row(g, n.sup, px * .65, font);
    const w = Math.max(sym.w, lo?.w || 0, hi?.w || 0), a = px * 1.1, d = px * .4;
    return { w: w + px * .15, a: a + (hi ? hi.a + hi.d : 0), d: d + (lo ? lo.a + lo.d : 0), draw(x, y) {
      sym.draw(x + (w - sym.w) / 2, y + px * .1);
      hi?.draw(x + (w - hi.w) / 2, y - a - hi.d); lo?.draw(x + (w - lo.w) / 2, y + d + lo.a);
    } };
  } else b = text(g, n.v, px, font);
  if (!n.sup && !n.sub) return b;
  const up = n.sup && row(g, n.sup, px * .65, font), dn = n.sub && row(g, n.sub, px * .65, font), base = b;
  const rise = up ? Math.max(px * .42, base.a - px * .35) : 0, drop = dn ? Math.max(px * .18, base.d - px * .1) : 0;
  return { w: base.w + Math.max(up?.w || 0, dn?.w || 0) + px * .06, a: Math.max(base.a, up ? rise + up.a : 0), d: Math.max(base.d, dn ? drop + dn.d : 0),
    draw(x, y) { base.draw(x, y); up?.draw(x + base.w + px * .03, y - rise); dn?.draw(x + base.w + px * .03, y + drop); } };
}

let on = true;
/** The "Show typed math as math" setting. Returns true when the value changed. */
export function setMath(v) { const changed = on !== v; on = v; return changed; }
export const mathOn = () => on;

/** Lay out a whole note at font size px. Lines without maths draw exactly like plain text.
    Neighbouring lines that each have one "=" are lined up on it. */
export function layoutNote(g, src, px, font, LH) {
  g.textBaseline = 'alphabetic'; g.font = `${px}px ${font}`;
  const m = g.measureText('Mg'), base = (LH * px + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
  let math = false;
  const lines = src.split('\n').map(l => {
    if (!on) return { parts: [text(g, l, px, font)], eq: false, x: 0 };   // exactly as typed
    const nodes = parse(l), eqs = nodes.flatMap((n, j) => n.t === 'txt' && n.v === '=' ? [j] : []);
    const plain = !nodes.some(isMath) && nodes.map(n => flat(n)).join('') === l;
    math ||= !plain;
    const parts = plain && eqs.length !== 1 ? [text(g, l, px, font)]
      : eqs.length === 1 ? [row(g, nodes.slice(0, eqs[0]), px, font), row(g, nodes.slice(eqs[0]), px, font)] : [row(g, nodes, px, font)];
    return { parts, eq: eqs.length === 1, x: 0 };
  });
  for (let i = 0; i < lines.length;) {
    let j = i; while (j < lines.length && lines[j].eq) j++;
    if (j - i > 1) { const col = Math.max(...lines.slice(i, j).map(l => l.parts[0].w)); for (let k = i; k < j; k++) lines[k].x = col - lines[k].parts[0].w; math = true; }
    i = Math.max(j, i + 1);
  }
  let w = 0, h = 0;
  for (const l of lines) {
    l.b = join(l.parts);
    const pad = l.b.a > px * .8 || l.b.d > px * .3 ? px * .12 : 0;
    const a = Math.max(base, l.b.a + pad), d = Math.max(LH * px - base, l.b.d + pad);
    l.y = h + a; h += a + d; w = Math.max(w, l.x + l.b.w);
  }
  return { w, h, math, draw(x, y) { g.textBaseline = 'alphabetic'; for (const l of lines) l.b.draw(x + l.x, y + l.y); } };
}
function flat(n) { return n.t === 'group' ? (n.bars ? '|' : '(') + n.body.map(flat).join('') + (n.bars ? '|' : ')') : n.t === 'txt' ? n.v : '\u0000'; }
