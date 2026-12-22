import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { imageOf, serverApi } from '@/lib/server-api';
type Props = { params: Promise<{ slug: string }>; children: ReactNode };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const d = await serverApi<{ store: { name: string; description: string | null; city_name: string; logo_key: string | null } }>(`/stores/${encodeURIComponent(slug)}?limit=1`);
  if (!d) return {};
  const description = (d.store.description || `${d.store.name} in ${d.store.city_name}. Order online with cash on delivery on Zahi Bazaar.`).slice(0, 160);
  return { title: `${d.store.name}, ${d.store.city_name}`, description, alternates: { canonical: `/store/${slug}` }, openGraph: { title: d.store.name, description, url: `/store/${slug}`, siteName: 'Zahi Bazaar', images: [imageOf(d.store.logo_key)] } };
}
export default function Layout({ children }: Props) { return children; }
