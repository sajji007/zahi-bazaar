// What search engines and WhatsApp previews see for a product: its own title, text, photo, price and stock.
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { JsonLd } from '@/components/PageText';
import { imageOf, serverApi, SITE } from '@/lib/server-api';
import { crumbs, hiddenFrom, seo } from '@/lib/seo';

type Data = { product: { title_en: string; title_ur: string | null; description_en: string | null; seo_title: string | null; seo_description: string | null; store_name: string; store_slug: string; category_slug?: string | null; rating_avg: number | string; rating_count: number };
  variants: { price: number; sale_price: number | null; available: number }[]; media: { storage_key: string }[] };
type Props = { params: Promise<{ slug: string }>; children: ReactNode };
const load = (slug: string) => serverApi<Data>(`/products/${encodeURIComponent(slug)}`);
const price = (d: Data) => Math.min(...d.variants.map((v) => Number(v.sale_price ?? v.price)));
const short = (s: string) => (s.length > 160 ? `${s.slice(0, 157).trimEnd()}…` : s);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params, d = await load(slug);
  if (!d) return {};
  const p = d.product, rs = d.variants.length ? `Rs ${(price(d) / 100).toLocaleString('en-PK')}` : '';
  const description = short(p.seo_description || p.description_en?.replace(/\s+/g, ' ').trim() || `${p.title_en} from ${p.store_name}${rs ? `, ${rs}` : ''}. Cash on delivery on Zahi Bazaar.`);
  return { ...hiddenFrom(await seo(), p.store_slug), title: p.seo_title || p.title_en, description, alternates: { canonical: `/p/${slug}` },
    openGraph: { title: `${p.title_en}${rs ? ` · ${rs}` : ''}`, description, url: `/p/${slug}`, siteName: 'Zahi Bazaar', images: [imageOf(d.media[0]?.storage_key)] } };
}
export default async function Layout({ params, children }: Props) {
  const { slug } = await params, d = await load(slug);
  const ld = d && d.variants.length ? { '@context': 'https://schema.org', '@type': 'Product', name: d.product.title_en, image: d.media.map((m) => imageOf(m.storage_key)), description: d.product.description_en ?? undefined,
    offers: { '@type': 'Offer', priceCurrency: 'PKR', price: (price(d) / 100).toFixed(2), url: `${SITE}/p/${slug}`, availability: `https://schema.org/${d.variants.some((v) => v.available > 0) ? 'InStock' : 'OutOfStock'}`, seller: { '@type': 'Organization', name: d.product.store_name } },
    ...(d.product.rating_count > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(d.product.rating_avg), reviewCount: d.product.rating_count } } : {}) } : null;
  const s = ld ? await seo() : null, cat = s?.categories.find((x) => x.slug === d?.product.category_slug);
  // "<" is escaped so that text written by a seller can never close the script tag
  return <>{ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />}
    {d && s?.brand && <JsonLd data={crumbs(SITE, [['Zahi Bazaar', '/'], ...(cat ? [[cat.name_en, `/search?category=${cat.slug}`] as [string, string]] : []), [d.product.title_en, `/p/${slug}`]])} />}{children}</>;
}
