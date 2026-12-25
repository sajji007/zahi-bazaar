'use client';
/** Asks again and again while the page is in front, and at once when it comes back to the front. A page nobody looks at asks rarely (`away`) or not at all,
 *  so a phone in the pocket does not use up its data and the server's day. Returns the stop function. */
export function every(fn: () => void, ms: number, away = 0): () => void {
  let last = Date.now();
  const run = () => { last = Date.now(); fn(); };
  const t = setInterval(() => { const gap = Date.now() - last; if (document.hidden ? away > 0 && gap >= away - 500 : gap >= ms - 500) run(); }, away ? Math.min(ms, away) : ms);
  const back = () => { if (!document.hidden && Date.now() - last > 5000) run(); };
  document.addEventListener('visibilitychange', back);
  return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); };
}
