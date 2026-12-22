'use client';
import { useParams } from 'next/navigation';
import { pick, useI18n } from '@/lib/i18n';
import { Msg, useApi } from '@/components/ui';

export default function Legal() {
  const { slug } = useParams<{ slug: string }>();
  const { locale } = useI18n();
  const { data, error } = useApi<{ title_en: string; title_ur: string | null; body_en: string; body_ur: string | null; is_draft_template: boolean; version: number }>(`/legal/${slug}`);
  if (error) return <Msg error={error} />;
  if (!data) return null;
  return (
    <article className="card legal">
      <h1>{pick(locale, data.title_en, data.title_ur)}</h1>
      {data.is_draft_template && <div className="alert info">Draft template — to be reviewed by a qualified lawyer before launch.</div>}
      <div style={{ whiteSpace: 'pre-wrap' }}>{pick(locale, data.body_en, data.body_ur)}</div>
      <p className="muted">Version {data.version}</p>
    </article>
  );
}
