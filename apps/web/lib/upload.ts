'use client';
import { API_URL, freshToken } from './api';

const MAX_SIDE = 1600;
const SHRINK_ABOVE = 300 * 1024;

/** Big photos are made smaller in the browser before upload (longest side 1600 px, JPEG), so they load fast
 *  and fit the free photo storage. PDFs, small pictures and PNG logos with see-through parts are sent as they are. */
export async function shrinkImage(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.size <= SHRINK_ABOVE || typeof createImageBitmap !== 'function') return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d'); if (!ctx) return file;
    if (file.type !== 'image/png') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(bmp, 0, 0, w, h); bmp.close?.();
    let out = await new Promise<Blob | null>((res) => canvas.toBlob(res, file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85));
    if (out && out.type === 'image/png' && out.size > 1_500_000) { // a big PNG photo: JPEG on white is far smaller
      ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
      out = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
    }
    return out && out.size < file.size ? out : file;
  } catch { return file; }
}

/** Uploads a file to the secure upload endpoint; the server checks the real file type and size. */
export async function uploadFile(file: File, purpose: string, sellerId?: string): Promise<{ id: string; key: string }> {
  const qs = new URLSearchParams({ purpose, ...(sellerId ? { sellerId } : {}) });
  const body = await shrinkImage(file);
  const token = await freshToken().catch(() => sessionStorage.getItem('zb_access'));
  const r = await fetch(`${API_URL}/v1/media/upload?${qs}`, { method: 'POST', body,
    headers: { 'content-type': 'application/octet-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message ?? `Upload failed (${r.status})`);
  return j;
}
