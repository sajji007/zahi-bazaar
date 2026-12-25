'use client';
// How the shop looks to customers (banner, pictures, colour, one line of news) and ways to bring customers to it (link, WhatsApp, QR poster).
import Link from '@/components/Link';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { api, mediaUrl } from '@/lib/api';
import { uploadFile } from '@/lib/upload';
import { useConfig } from '@/lib/flags';
import { Icon } from './icons';
import { printPage } from '@/lib/print';
import { Msg, useAction } from './ui';

export const SHOP_PALETTE = ['#2F5BFF', '#FF7A1F', '#FFD12E', '#5B2BD9', '#0A7D4F', '#D6336C', '#0E7490', '#14121F'];
type Look = { name: string; slug: string; banner_key: string | null; photo_keys: string[]; notice: string | null; color: string | null };
const PIC = 'image/jpeg,image/png,image/webp';

export function ShopLook({ sellerId, shop, onSaved }: { sellerId: string; shop: Look; onSaved: () => void }) {
  const act = useAction(), [notice, setNotice] = useState(shop.notice ?? ''), most = Number(useConfig()?.settings['seller.max_shop_photos'] ?? 6), color = shop.color ?? SHOP_PALETTE[0];
  const put = (body: object, done: string) => act.run(() => api(`/seller/${sellerId}/store`, { method: 'PATCH', body }), done).then((r) => { if (r) onSaved(); });
  const banner = (f?: File) => f && act.run(async () => { const u = await uploadFile(f, 'store_banner', sellerId); return api(`/seller/${sellerId}/store`, { method: 'PATCH', body: { bannerKey: u.key } }); }, 'Banner lag gaya').then((r) => { if (r) onSaved(); });
  const photos = (fs: FileList | null) => { const list = [...(fs ?? [])].slice(0, most - shop.photo_keys.length); if (list.length) act.run(async () => {
    const keys = [...shop.photo_keys]; for (const f of list) keys.push((await uploadFile(f, 'store_photo', sellerId)).key);
    return api(`/seller/${sellerId}/store`, { method: 'PATCH', body: { photoKeys: keys } }); }, 'Tasveerein lag gayin').then((r) => { if (r) onSaved(); }); };
  return (
    <div className="card stack shoplook">
      <div className="row between"><h3>Dukaan ki shakal</h3><Link href={`/store/${shop.slug}`} className="btn ghost sm">Gahak ko kaise dikhti hai</Link></div>
      <div className="bannerbox" style={{ background: color }}>{shop.banner_key && /* eslint-disable-next-line @next/next/no-img-element */ <img src={mediaUrl(shop.banner_key)} alt="Dukaan ka banner" />}
        <div className="row"><label className="btn sm">{shop.banner_key ? 'Banner badlein' : 'Banner lagayein'}<input type="file" accept={PIC} hidden disabled={act.busy} onChange={(e) => { banner(e.target.files?.[0]); e.target.value = ''; }} /></label>
          {shop.banner_key && <button type="button" className="btn ghost sm" disabled={act.busy} onClick={() => put({ bannerKey: null }, 'Banner hat gaya')}>Hatayein</button>}</div></div>
      <small className="muted">Chaurhi tasveer sab se achhi lagti hai (1600 x 500). 5 MB tak.</small>
      <div><b>Dukaan ki tasveerein</b> <span className="muted">{shop.photo_keys.length} / {most}</span>
        <div className="picrow">{shop.photo_keys.map((k) => <span key={k}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={mediaUrl(k)} alt="Dukaan" /><button type="button" aria-label="Yeh tasveer hatayein" disabled={act.busy} onClick={() => put({ photoKeys: shop.photo_keys.filter((x) => x !== k) }, 'Tasveer hat gayi')}>×</button></span>)}
          {shop.photo_keys.length < most && <label className="addpic"><Icon name="image" size={26} />Dalein<input type="file" accept={PIC} multiple hidden disabled={act.busy} onChange={(e) => { photos(e.target.files); e.target.value = ''; }} /></label>}</div></div>
      <div><b>Rang</b><div className="colors" role="group" aria-label="Dukaan ka rang">{SHOP_PALETTE.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={c === color} className={c === color ? 'on' : ''} style={{ background: c }} disabled={act.busy} onClick={() => put({ color: c }, 'Rang badal gaya')} />)}</div></div>
      <form onSubmit={(e) => { e.preventDefault(); put({ notice }, notice.trim() ? 'Elaan lag gaya' : 'Elaan hat gaya'); }}><label htmlFor="shop-notice"><b>Aaj ka elaan</b> <span className="muted">dukaan ke page par sab se upar</span></label>
        <div className="row nowrap"><input id="shop-notice" value={notice} maxLength={160} placeholder="Jaise: Jumme ko 10% kam" onChange={(e) => setNotice(e.target.value)} />{notice.trim() !== (shop.notice ?? '') && <button className="btn" disabled={act.busy}>{notice.trim() ? 'Lagayein' : 'Hatayein'}</button>}</div></form>
      <Msg error={act.error} ok={act.ok} />
    </div>
  );
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export function ShareShop({ shop }: { shop: Look }) {
  const [url, setUrl] = useState(''), [qr, setQr] = useState(''), [copied, setCopied] = useState(false);
  useEffect(() => { const u = `${window.location.origin}/store/${shop.slug}`; setUrl(u); QRCode.toDataURL(u, { margin: 1, width: 720 }).then(setQr).catch(() => {}); }, [shop.slug]);
  const text = `${shop.name}: ab ghar baithe order karein, paise saman milne par. ${url}`, color = shop.color ?? SHOP_PALETTE[0];
  const poster = () => printPage(`<div class="p"><i style="background:${esc(color)}"></i><h1>${esc(shop.name)}</h1><p class="u">گھر بیٹھے آرڈر کریں، پیسے سامان ملنے پر</p><img src="${qr}"><h2>Phone ka camera yahan karein</h2><p>${esc(url.replace(/^https?:\/\//, ''))}</p><footer>Zahi Bazaar</footer></div>`,
    '@page{size:A4;margin:0}body{margin:0;font-family:"Anek Latin",Arial,sans-serif;text-align:center;color:#14121F}.p{padding:0 18mm 14mm}i{display:block;height:46mm;margin:0 -18mm 14mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}h1{font-size:46pt;margin:0;line-height:1.1}.u{font:22pt "Zahi Nastaliq","Noto Nastaliq Urdu",serif;direction:rtl;margin:8mm 0;line-height:2}img{width:105mm}h2{font-size:22pt;margin:8mm 0 2mm}p{font-size:15pt;margin:0}footer{margin-top:14mm;font-size:16pt;font-weight:700}');
  return <div className="card shareshop"><div>{qr && /* eslint-disable-next-line @next/next/no-img-element */ <img src={qr} alt="Dukaan ka QR code" width={132} height={132} />}</div>
    <div className="stack"><h3>Gahak lane ke liye</h3><p className="muted">Link bhejein, ya QR ka poster chhaap kar dukaan par laga dein. Camera karte hi aap ki dukaan khulti hai.</p>
      <div className="row"><a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">WhatsApp par bhejein</a>
        <button type="button" className="btn ghost" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { prompt('Dukaan ka link', url); } }}>{copied ? 'Copy ho gaya' : 'Link copy karein'}</button>
        <button type="button" className="btn ghost" disabled={!qr} onClick={poster}><Icon name="print" size={18} /> QR poster</button></div></div></div>;
}
