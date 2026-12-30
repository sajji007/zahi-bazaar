import type { MetadataRoute } from 'next';
import { serverApi, SITE } from '@/lib/server-api';
export const dynamic = 'force-dynamic'; // products and shops change every day; built when a search engine asks
type S = { products: { slug: string; at: string }[]; stores: { slug: string }[]; categories: { slug: string }[]; cities: { slug: string }[]; pages: { slug: string; at: string }[] };
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const d = await serverApi<S>('/sitemap', 3600);
  const u = (path: string, lastModified?: string) => ({ url: `${SITE}${path}`, ...(lastModified ? { lastModified } : {}) });
  return [...['', '/categories', '/search', '/legal/terms', '/legal/privacy', '/legal/returns', '/get'].map((p) => u(p)), ...(d?.cities ?? []).map((c) => u(`/city/${c.slug}`)),
    ...(d?.categories ?? []).map((c) => u(`/search?category=${c.slug}`)), ...(d?.stores ?? []).map((s) => u(`/store/${s.slug}`)), ...(d?.pages ?? []).map((p) => u(`/pages/${p.slug}`, p.at)), ...(d?.products ?? []).map((p) => u(`/p/${p.slug}`, p.at))];
}
