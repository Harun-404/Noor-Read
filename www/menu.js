'use strict';
// Draws a menu of the shared toolbar (toolbar.js decides what is in it) and reports what is picked. This view covers the window while
// a menu is open, so a click anywhere outside the menu lands here and closes it.
(() => {
  const pop = document.getElementById('tbPop');
  let sliding = false, turn = 0;
  toolmenu.onRender((d) => {
    if (sliding) return;   // the size slider is being dragged: do not replace it under the pointer
    document.documentElement.setAttribute('style', d.rootStyle || '');
    pop.className = d.kind;
    pop.innerHTML = d.html;
    // The window's width as the toolbar sees it: this view's own innerWidth can still be the old size (it waits outside the window, and
    // has not caught up with a maximize yet), which put the menu far to the left of its button.
    pop.style.left = Math.max(8, Math.min(d.width - pop.offsetWidth - 8, d.right - pop.offsetWidth)) + 'px';
    pop.style.top = (d.bottom + 6) + 'px';
    // say "ready" once it has really been drawn (the timer covers a view that gets no frames while it waits outside the window)
    const mine = ++turn;
    let done = false;
    const ready = () => { if (!done && mine === turn) { done = true; toolmenu.ready(); } };
    requestAnimationFrame(() => requestAnimationFrame(ready));
    setTimeout(ready, 80);
  });
  toolmenu.onClear(() => { turn++; sliding = false; pop.innerHTML = ''; });

  const send = (e, type) => {
    const n = e.target.closest && e.target.closest('[data-k]');
    if (n && !n.disabled) toolmenu.event({ k: Number(n.dataset.k), type, value: n.value });
  };
  document.addEventListener('click', (e) => { if (e.target.tagName !== 'INPUT') send(e, 'click'); });
  document.addEventListener('input', (e) => send(e, 'input'));
  document.addEventListener('change', (e) => { sliding = false; send(e, 'change'); });
  document.addEventListener('contextmenu', (e) => { e.preventDefault(); send(e, 'contextmenu'); });
  document.addEventListener('pointerdown', (e) => {
    if (!pop.contains(e.target)) return toolmenu.dismiss(true);
    if (e.target.type === 'range') sliding = true;
  });
  addEventListener('pointerup', () => { sliding = false; }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') toolmenu.dismiss(true); });
  addEventListener('blur', () => { if (document.activeElement?.type !== 'color') toolmenu.dismiss(false); });   // (the system colour picker takes the focus itself)
})();
