import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { pageMeta, seo } from '@/lib/seo';
import { serverApi } from '@/lib/server-api';
type Props = { params: Promise<{ slug: string }>; children: ReactNode };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const [s, d] = await Promise.all([seo(), serverApi<{ title_en: string; is_draft_template: boolean }>(`/legal/${encodeURIComponent(slug)}`)]);
  if (!d) return {};
  const draft: Metadata = d.is_draft_template ? { robots: { index: false, follow: true } } : {};   // an unfinished text does not belong in Google
  return s?.texts ? { ...pageMeta(`/legal/${slug}`, d.title_en, `${d.title_en} of Zahi Bazaar, the online bazaar of Pakistan.`), ...draft } : { alternates: { canonical: `/legal/${slug}` }, ...draft };
}
export default function Layout({ children }: Props) { return children; }
