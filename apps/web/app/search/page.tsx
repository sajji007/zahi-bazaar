'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Grid, Msg, useApi, type Card } from '@/components/ui';
import { useI18n } from '@/lib/i18n';

function Results() {
  const sp = useSearchParams();
  const { t } = useI18n();
  const q = sp.get('q') ?? '';
  const [mode, setMode] = useState('all');
  const [sort, setSort] = useState(q ? 'relevance' : 'popular');
  const [cat, setCat] = useState(sp.get('category') ?? '');
  const cats = useApi<{ categories: { id: string; slug: string; name_en: string; parent_id: string | null }[] }>('/categories');
  const { data, error, loading } = useApi<{ items: Card[] }>(`/search?q=${encodeURIComponent(q)}&mode=${mode}&sort=${sort}${cat ? `&category=${cat}` : ''}`);
  return (
    <div className="stack">
      <h1>{q ? `“${q}”` : t('search')}</h1>
      <div className="row">
        <select style={{ width: 'auto' }} value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="all">All</option><option value="local">Local (my city)</option><option value="nationwide">Nationwide</option>
        </select>
        <select style={{ width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="relevance">Relevance</option><option value="popular">Popular</option><option value="newest">Newest</option>
          <option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option><option value="rating">Rating</option>
        </select>
        <select style={{ width: 'auto' }} value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>
          {cats.data?.categories.map((c) => <option key={c.id} value={c.slug}>{c.parent_id ? '— ' : ''}{c.name_en}</option>)}
        </select>
      </div>
      <Msg error={error} />
      {loading ? <p className="muted">{t('loading')}</p> : <Grid items={data?.items ?? []} />}
    </div>
  );
}
export default function SearchPage() { return <Suspense><Results /></Suspense>; }
