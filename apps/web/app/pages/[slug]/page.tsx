'use client';
import { useParams } from 'next/navigation';
import { Blocks, type Block } from '@/components/Blocks';
import { Empty, useApi } from '@/components/ui';
import { pick, useI18n } from '@/lib/i18n';

export default function CustomPage() {
  const { slug } = useParams<{ slug: string }>(); const { locale, t } = useI18n(); const ur = locale === 'ur';
  const { data, error } = useApi<{ title_en: string; title_ur: string | null; blocks: Block[] }>(`/pages/${encodeURIComponent(slug)}`);
  if (error) return <Empty text={ur ? 'یہ صفحہ موجود نہیں۔' : 'This page does not exist.'} href="/" action={ur ? 'پہلے صفحے پر جائیں' : 'Go to the first page'} />;
  if (!data) return <p className="muted">{t('loading')}</p>;
  return <article className="card" style={{ maxWidth: 820, margin: '0 auto' }}><h1>{pick(locale, data.title_en, data.title_ur)}</h1><Blocks blocks={data.blocks} /></article>;
}
