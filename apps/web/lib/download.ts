'use client';
import { API_URL, freshToken } from './api';
/** Fetches a file that needs a login and hands it to the browser as a download. */
export async function download(path: string, name: string) {
  const token = await freshToken();
  const r = await fetch(`${API_URL}/v1${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error?.message ?? `Download failed (${r.status})`);
  saveBlob(await r.blob(), name);
}
/** Hands a file made in the page to the browser; inside the shop and admin apps it lands in the phone's Downloads. */
export function saveBlob(b: Blob, name: string) {
  const a = document.createElement('a'), url = URL.createObjectURL(b);
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
