import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { serverApi } from '@/lib/server-api';
type Props = { params: Promise<{ slug: string }>; children: ReactNode };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = await serverApi<{ title_en: string; seo_title: string | null; seo_description: string | null }>(`/pages/${encodeURIComponent(slug)}`);
  return p ? { title: p.seo_title || p.title_en, description: p.seo_description ?? undefined, alternates: { canonical: `/pages/${slug}` } } : {};
}
export default function Layout({ children }: Props) { return children; }
