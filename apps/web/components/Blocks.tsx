'use client';
// Draws a custom page made in Admin → Pages. Text is always shown as text, never run as HTML.
import Link from '@/components/Link';
import { mediaUrl } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
export type Block = { type: 'heading' | 'text' | 'image' | 'button' | 'faq' | 'divider'; en?: string; ur?: string; answerEn?: string; answerUr?: string; key?: string; href?: string };
const safeHref = (h?: string) => (h && /^(\/(?!\/)|https:\/\/)/.test(h) ? h : '/');
export function Blocks({ blocks }: { blocks: Block[] }) {
  const { locale } = useI18n(); const ur = locale === 'ur';
  const t = (en?: string, u?: string) => (ur && u ? u : en) ?? '';
  return <div className="stack">{blocks.map((b, i) => b.type === 'heading' ? <h2 key={i}>{t(b.en, b.ur)}</h2>
    : b.type === 'text' ? <p key={i} style={{ whiteSpace: 'pre-line' }}>{t(b.en, b.ur)}</p>
    // eslint-disable-next-line @next/next/no-img-element
    : b.type === 'image' && b.key ? <img key={i} src={mediaUrl(b.key)} alt={t(b.en, b.ur)} loading="lazy" style={{ borderRadius: 12 }} />
    : b.type === 'button' ? <p key={i}><Link className="btn" href={safeHref(b.href)}>{t(b.en, b.ur)}</Link></p>
    : b.type === 'faq' ? <details key={i} className="card"><summary><b>{t(b.en, b.ur)}</b></summary><p style={{ whiteSpace: 'pre-line' }}>{t(b.answerEn, b.answerUr)}</p></details>
    : b.type === 'divider' ? <hr key={i} /> : null)}</div>;
}
