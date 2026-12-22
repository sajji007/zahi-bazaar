// Reads public data while the page is made on the server (titles, search-engine text, sitemap). Never sends a login.
const API = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '');
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://bazaar.zahi.pk').replace(/\/$/, '');
/** Returns null when the thing does not exist or the server cannot be reached: a page must still open without its extra text. */
export async function serverApi<T>(path: string, seconds = 60): Promise<T | null> {
  try {
    const r = await fetch(`${API}/v1${path}`, { headers: { 'x-client-platform': 'web' }, next: { revalidate: seconds }, signal: AbortSignal.timeout(4000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; }
}
export const imageOf = (key?: string | null) => (key ? `${API}/media/${key}` : `${SITE}/brand/icon-512.png`);
