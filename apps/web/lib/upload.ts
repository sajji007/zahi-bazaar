'use client';
import { API_URL } from './api';

/** Uploads a file to the secure upload endpoint; the server checks the real file type and size. */
export async function uploadFile(file: File, purpose: string, sellerId?: string): Promise<{ id: string; key: string }> {
  const qs = new URLSearchParams({ purpose, ...(sellerId ? { sellerId } : {}) });
  const token = sessionStorage.getItem('zb_access');
  const r = await fetch(`${API_URL}/v1/media/upload?${qs}`, { method: 'POST', body: file,
    headers: { 'content-type': 'application/octet-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message ?? `Upload failed (${r.status})`);
  return j;
}
