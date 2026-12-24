'use client';
import { bridge } from './inapp';
/** Prints a small page of its own (a packing slip, a poster) without leaving the screen. Text in `html` must already be made safe. */
export function printPage(html: string, css: string) {
  const own = bridge();
  const page = () => `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:"Anek Latin";src:url(${location.origin}/fonts/anek-latin.woff2)}@font-face{font-family:"Zahi Nastaliq";src:url(${location.origin}/fonts/noto-nastaliq-urdu.woff2)}${css}</style>${html}`;
  if (own) { own.print(page()); return; }
  document.getElementById('zb-print')?.remove();
  const f = document.createElement('iframe'); f.id = 'zb-print'; f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;inset-inline-start:-9999px;width:800px;height:1100px;border:0';
  f.srcdoc = page();
  f.onload = async () => { const d = f.contentDocument!; try { await d.fonts.ready; } catch { /* print anyway */ } setTimeout(() => { f.contentWindow?.focus(); f.contentWindow?.print(); }, 150); };
  document.body.appendChild(f);
}
