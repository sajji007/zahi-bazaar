// What the owner has set for search engines (Admin → Settings → Google). Read on the server while a page is made.
import type { Metadata } from 'next';
import { cache } from 'react';
import { serverApi } from './server-api';

export type Seo = { texts: boolean; brand: boolean; homeTitle: string; homeDescription: string; categoryTitle: string; categoryDescription: string; hiddenShops: string[]; social: string[];
  pageText: boolean; homeText: Words; cityText: Words; categories: SeoCat[] };
export type Words = { en: string | null; ur: string | null };
export type SeoCat = { id: string; parent_id: string | null; slug: string; name_en: string; name_ur: string | null; seo_title: string | null; seo_text_en: string | null; seo_text_ur: string | null };
/** Asked once for a page, however many parts of the page need it. */
export const seo = cache(() => serverApi<Seo>('/seo'));

/** "{name} {urdu}" with the names of a category; an empty bracket or a double space never stays behind. */
export const fill = (text: string, name: string, urdu: string | null) =>
  text.replaceAll('{name}', name).replaceAll('{urdu}', urdu ?? '').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();

/** The same for a longer text: the line breaks stay. */
export const fillText = (w: Words, name: string, urdu: string | null): Words => { const f = (t: string | null) => t && t.replaceAll('{name}', name).replaceAll('{urdu}', urdu ?? name); return { en: f(w.en), ur: f(w.ur) }; };
/** "Home > Mobiles > …" above the title in Google. */
export const crumbs = (site: string, steps: [name: string, path: string][]) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: steps.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${site}${path}` })) });

/** Title, text and address of one page, for Google and for a shared link. */
export function pageMeta(path: string, title: string, description: string): Metadata {
  return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path, siteName: 'Zahi Bazaar', type: 'website', images: ['/brand/icon-512.png'] } };
}
/** A shop on the owner's list stays open for everybody but is not shown in Google. */
export const hiddenFrom = (s: Seo | null, shop: string): Metadata => (s?.hiddenShops.includes(shop) ? { robots: { index: false, follow: false } } : {});
