import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { serverApi } from '@/lib/server-api';
type Props = { params: Promise<{ slug: string }>; children: ReactNode };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const c = (await serverApi<{ cities: { slug: string; name_en: string; name_ur: string | null }[] }>('/cities'))?.cities.find((x) => x.slug === slug);
  if (!c) return {};
  return { title: `Online shopping in ${c.name_en}${c.name_ur ? ` · ${c.name_ur}` : ''}`, description: `Order from shops in ${c.name_en} on Zahi Bazaar: home delivery and cash on delivery.`, alternates: { canonical: `/city/${slug}` } };
}
export default function Layout({ children }: Props) { return children; }
