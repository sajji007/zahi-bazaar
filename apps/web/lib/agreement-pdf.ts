'use client';
// Makes the agreement as a real PDF on the phone itself. Every page is drawn as a picture, because only the browser can write Urdu correctly;
// the pictures are then put into a small PDF. Nothing is sent anywhere.
import { saveBlob } from './download';

export type PdfPart = { body: string; rtl: boolean };
export type AgreementPdf = { rows: [string, string][]; parts: PdfPart[]; sign: { path: string; name: string; shop: string; operator: string; box: [number, number] } | null; foot: string; name: string };
const W = 1240, H = 1754, M = 96, INK = '#111111', SOFT = '#555555';   // A4 at 150 dots an inch

let fonts: Promise<void> | null = null;
const loadFonts = () => (fonts ??= Promise.all([['ZbPdfLatin', 'anek-latin', '100 800'], ['ZbPdfUrdu', 'noto-nastaliq-urdu', '400 700']].map(async ([n, f, weight]) => {
  document.fonts.add(await new FontFace(n!, `url(/fonts/${f}.woff2)`, { weight }).load());
})).then(() => undefined).catch((e) => { fonts = null; throw e; }));

export async function agreementPdf(a: AgreementPdf) {
  await loadFonts();
  const pages: HTMLCanvasElement[] = []; let c!: CanvasRenderingContext2D, y = 0;
  const page = () => { const k = document.createElement('canvas'); k.width = W; k.height = H; c = k.getContext('2d')!; c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.fillStyle = INK; c.textBaseline = 'alphabetic'; pages.push(k); y = M; };
  const need = (h: number) => { if (y + h > H - M) page(); };
  const isUr = (s: string) => /[\u0600-\u06FF]/.test(s);
  const font = (size: number, bold: boolean, ur: boolean) => { c.font = `${bold ? 700 : 400} ${size}px ${ur ? 'ZbPdfUrdu, ZbPdfLatin' : 'ZbPdfLatin, ZbPdfUrdu'}`; };
  const wrap = (s: string, w: number) => { const out: string[] = []; let l = ''; for (const x of s.split(/\s+/).filter(Boolean)) { const t = l ? `${l} ${x}` : x; if (l && c.measureText(t).width > w) { out.push(l); l = x; } else l = t; } if (l) out.push(l); return out; };
  /** Writes a paragraph and moves down. `keep` more points must fit under it, so a heading never stays alone at the foot of a page. */
  const para = (s: string, o: { size: number; bold?: boolean; rtl?: boolean; color?: string; keep?: number }) => {
    const ur = !!o.rtl, set = () => { font(o.size, !!o.bold, ur); c.fillStyle = o.color ?? INK; c.direction = ur ? 'rtl' : 'ltr'; c.textAlign = ur ? 'right' : 'left'; };
    const lh = Math.round(o.size * (ur ? 2.25 : 1.45)); set(); const ls = wrap(s, W - 2 * M); need(lh + (o.keep ?? 0));
    for (const l of ls) { need(lh); set(); c.fillText(l, ur ? W - M : M, y + lh * (ur ? 0.62 : 0.75)); y += lh; }
  };
  page();
  font(40, true, false); c.direction = 'ltr'; c.textAlign = 'left'; c.fillText('Seller Agreement', M, y + 40);
  font(32, true, true); c.direction = 'rtl'; c.textAlign = 'right'; c.fillText('دکان کا معاہدہ', W - M, y + 40); y += 84;
  for (const [k, v] of a.rows) {
    const ur = isUr(v); font(23, false, ur); const x = M + 250, ls = wrap(v, W - M - x - 16), lh = ur ? 50 : 32, h = ls.length * lh + 18; need(h);
    c.strokeStyle = '#BBBBBB'; c.lineWidth = 1; c.strokeRect(M, y, 250, h); c.strokeRect(x, y, W - M - x, h);
    c.direction = 'ltr'; c.textAlign = 'left'; font(23, true, false); c.fillText(k, M + 14, y + 33); font(23, false, ur);
    ls.forEach((l, i) => c.fillText(l, x + 14, y + 33 + i * lh)); y += h;
  }
  y += 18;
  a.parts.forEach((p, n) => {
    if (n) page();
    const s = p.rtl ? 24 : 22;
    for (const b of p.body.split(/\n\s*\n/)) { const [h, ...r] = b.split('\n'); y += p.rtl ? 6 : 12; para(h!, { size: s + 2, bold: true, rtl: p.rtl, keep: s * 3 }); if (r.length) para(r.join(' '), { size: s, rtl: p.rtl }); }
  });
  if (a.sign) {
    const s = a.sign, w = 380, x2 = W - M - w; need(240); y += 20; c.save(); c.translate(M, y); const k = 300 / s.box[0]; c.scale(k, k); c.strokeStyle = INK; c.lineWidth = 4; c.lineCap = c.lineJoin = 'round'; c.stroke(new Path2D(s.path)); c.restore();
    y += Math.round(s.box[1] * k) + 12; c.fillStyle = INK; c.fillRect(M, y, w, 2); c.fillRect(x2, y, w, 2);
    for (const [x, t, u] of [[M, s.name, s.shop], [x2, s.operator, 'Zahi Bazaar']] as const) { c.direction = 'ltr'; c.textAlign = 'left'; c.fillStyle = INK; font(24, true, isUr(t)); c.fillText(t, x, y + 36, w); c.fillStyle = SOFT; font(20, false, isUr(u)); c.fillText(u, x, y + 68, w); }
    y += 84;
  }
  y += 14; para(a.foot, { size: 18, color: SOFT });
  pages.forEach((k, i) => { c = k.getContext('2d')!; font(18, false, false); c.fillStyle = SOFT; c.direction = 'ltr'; c.textAlign = 'center'; c.fillText(`${i + 1} / ${pages.length}`, W / 2, H - 44); });
  saveBlob(await pdf(pages), a.name);
}

/** The smallest PDF that holds one JPEG picture on each A4 page. */
async function pdf(pages: HTMLCanvasElement[]) {
  const enc = new TextEncoder(), out: BlobPart[] = [], at: number[] = []; let n = 0;
  const put = (x: string | Uint8Array<ArrayBuffer>) => { const b = typeof x === 'string' ? enc.encode(x) : x; out.push(b); n += b.length; };
  const obj = (id: number, body: () => void) => { at[id] = n; put(`${id} 0 obj\n`); body(); put('\nendobj\n'); };
  put('%PDF-1.4\n');
  obj(1, () => put('<</Type/Catalog/Pages 2 0 R>>'));
  obj(2, () => put(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`));
  for (const [i, k] of pages.entries()) {
    const id = 3 + i * 3, blob = await new Promise<Blob | null>((r) => k.toBlob(r, 'image/jpeg', 0.82)); if (!blob) throw new Error('PDF nahi ban saki');
    const jpg = new Uint8Array(await blob.arrayBuffer()), draw = 'q 595 0 0 842 0 0 cm /P Do Q';
    obj(id, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</XObject<</P ${id + 1} 0 R>>>>/Contents ${id + 2} 0 R>>`));
    obj(id + 1, () => { put(`<</Type/XObject/Subtype/Image/Width ${W}/Height ${H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`); put(jpg); put('\nendstream'); });
    obj(id + 2, () => put(`<</Length ${draw.length}>>\nstream\n${draw}\nendstream`));
  }
  const start = n; put(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${at.length}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(out, { type: 'application/pdf' });
}
