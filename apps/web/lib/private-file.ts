'use client';
import { API_URL, freshToken } from './api';
/** Opens a private file (receipt, document) in a new tab. The tab opens at once, because a phone blocks one that comes later. */
export async function openPrivate(key: string): Promise<void> {
  const tab = window.open('', '_blank');
  try {
    const token = await freshToken().catch(() => sessionStorage.getItem('zb_access'));
    const r = await fetch(`${API_URL}/v1/media/private?key=${encodeURIComponent(key)}`, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error('File nahi khul saki');
    const url = URL.createObjectURL(await r.blob());
    if (tab) tab.location.href = url; else window.location.href = url;
  } catch (e) { tab?.close(); throw e; }
}
