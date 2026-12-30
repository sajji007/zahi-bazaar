// What the owner has set for search engines (Admin → Settings → Google). Read on the server while a page is made.
import type { Metadata } from 'next';
import { serverApi } from './server-api';

export type Seo = { texts: boolean; brand: boolean; homeTitle: string; homeDescription: string; categoryTitle: string; categoryDescription: string; hiddenShops: string[]; social: string[] };
export const seo = () => serverApi<Seo>('/seo');

/** "{name} {urdu}" with the names of a category; an empty bracket or a double space never stays behind. */
export const fill = (text: string, name: string, urdu: string | null) =>
  text.replaceAll('{name}', name).replaceAll('{urdu}', urdu ?? '').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();

/** Title, text and address of one page, for Google and for a shared link. */
export function pageMeta(path: string, title: string, description: string): Metadata {
  return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path, siteName: 'Zahi Bazaar', type: 'website', images: ['/brand/icon-512.png'] } };
}
/** A shop on the owner's list stays open for everybody but is not shown in Google. */
export const hiddenFrom = (s: Seo | null, shop: string): Metadata => (s?.hiddenShops.includes(shop) ? { robots: { index: false, follow: false } } : {});
