import type { Metadata } from 'next';
import SearchView from '@/components/SearchView';
import { fill, pageMeta, seo } from '@/lib/seo';
import { serverApi } from '@/lib/server-api';
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const p = await searchParams, slug = typeof p.category === 'string' ? p.category : '';
  if (p.q) return { title: 'Search', robots: { index: false, follow: true } };   // endless search results do not belong in Google
  const [s, cats] = await Promise.all([seo(), slug ? serverApi<{ categories: { slug: string; name_en: string; name_ur: string | null }[] }>('/categories') : null]);
  const c = cats?.categories.find((x) => x.slug === slug), path = c ? `/search?category=${c.slug}` : '/search';
  if (!s?.texts) return { alternates: { canonical: path } };
  if (c && s.categoryTitle) return pageMeta(path, fill(s.categoryTitle, c.name_en, c.name_ur), fill(s.categoryDescription, c.name_en, c.name_ur));
  return pageMeta(path, 'All Products | Online Shopping in Pakistan', 'All products on Zahi Bazaar in one place, with cash on delivery. Shop Local. Shop Pakistan.');
}
export default function Page() { return <SearchView />; }
