import type { Metadata } from 'next';
import SearchView from '@/components/SearchView';
import { JsonLd, PageText } from '@/components/PageText';
import { crumbs, fill, pageMeta, seo } from '@/lib/seo';
import { SITE } from '@/lib/server-api';
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const p = await searchParams, slug = typeof p.category === 'string' ? p.category : '';
  if (p.q) return { title: 'Search', robots: { index: false, follow: true } };   // endless search results do not belong in Google
  const s = await seo(), c = s?.categories.find((x) => x.slug === slug), path = c ? `/search?category=${c.slug}` : '/search';
  if (!s?.texts) return { alternates: { canonical: path } };
  if (c && (c.seo_title || s.categoryTitle)) return pageMeta(path, c.seo_title || fill(s.categoryTitle, c.name_en, c.name_ur), fill(s.categoryDescription, c.name_en, c.name_ur));
  return pageMeta(path, 'All Products | Online Shopping in Pakistan', 'All products on Zahi Bazaar in one place, with cash on delivery. Shop Local. Shop Pakistan.');
}
export default async function Page({ searchParams }: Props) {
  const p = await searchParams, s = await seo(), all = s?.categories ?? [], c = p.q ? undefined : all.find((x) => x.slug === p.category), up = c?.parent_id ? all.find((x) => x.id === c.parent_id) : undefined;
  const step = (x: { name_en: string; slug: string }): [string, string] => [x.name_en, `/search?category=${x.slug}`];
  return <>{c && s?.brand && <JsonLd data={crumbs(SITE, [['Zahi Bazaar', '/'], ...(up ? [step(up)] : []), step(c)])} />}
    <SearchView cats={all.map(({ id, slug, name_en, name_ur, parent_id }) => ({ id, slug, name_en, name_ur, parent_id }))} />
    {c && s?.pageText && <PageText words={{ en: c.seo_text_en, ur: c.seo_text_ur }} cats={all} now={c.slug} />}</>;
}
