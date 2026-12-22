'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, mediaUrl, rs } from '@/lib/api';
import { pick, useI18n } from '@/lib/i18n';
import { Icon } from './icons';

export function useApi<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(() => {
    if (!path) return;
    setLoading(true); setError(null);
    api<T>(path).then(setData).catch((e: Error) => setError(e.message)).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}

export function Msg({ error, ok }: { error?: string | null; ok?: string | null }) {
  if (error) return <div className="alert err" role="alert">{error}</div>;
  if (ok) return <div className="alert ok" role="status">{ok}</div>;
  return null;
}

/** Runs an API action and reports the outcome; returns [run, busy, error, ok]. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async <T,>(fn: () => Promise<T>, success?: string): Promise<T | undefined> => {
    setBusy(true); setError(null); setOk(null);
    try { const r = await fn(); if (success) setOk(success); return r; }
    catch (e) {
      const err = e as ApiError;
      setError(err.code === 'reauth_required' ? 'Please confirm your password and authenticator code first (Admin → Security check).' : err.message);
      return undefined;
    } finally { setBusy(false); }
  };
  return { run, busy, error, ok };
}

export type Card = { id: string; slug: string; title_en: string; title_ur?: string | null; price: number; list_price: number;
  image_key?: string | null; store_name: string; rating_avg?: number; is_local?: boolean };

export function ProductCard({ p }: { p: Card }) {
  const { locale } = useI18n();
  const off = Number(p.list_price) > Number(p.price) ? Math.round((1 - Number(p.price) / Number(p.list_price)) * 100) : 0;
  return (
    <Link href={`/p/${p.slug}`} className="pcard">
      <div className="pimg">
        {p.image_key
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={mediaUrl(p.image_key)} alt={p.title_en} loading="lazy" />
          // eslint-disable-next-line @next/next/no-img-element
          : <img className="noimg" src="/brand/zahi-bazaar-logo-transparent.png" alt="" loading="lazy" />}
        {off > 0 && <span className="off">{locale === 'ur' ? `${off}٪ رعایت` : `${off}% off`}</span>}
      </div>
      <div className="b">
        <div className="price">{rs(p.price)} {off > 0 && <span className="strike">{rs(p.list_price)}</span>}</div>
        <div className="title">{pick(locale, p.title_en, p.title_ur)}</div>
        <div className="muted">{p.store_name}</div>
      </div>
    </Link>
  );
}

export function Grid({ items, rail }: { items: Card[]; rail?: boolean }) {
  const { t } = useI18n();
  if (!items.length) return <Empty text={t('empty')} />;
  return <div className={rail ? 'grid rail' : 'grid'}>{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>;
}

export function Json({ v }: { v: unknown }) { return <pre className="json">{JSON.stringify(v, null, 2)}</pre>; }

/** An empty page says what to do next. */
export function Empty({ text, href, action, icon = 'box' }: { text: string; href?: string; action?: string; icon?: string }) {
  return <div className="emptybox"><Icon name={icon} size={40} /><p>{text}</p>{href && action && <Link className="btn" href={href}>{action}</Link>}</div>;
}
