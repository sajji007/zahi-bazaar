'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Empty, Grid, Msg, useApi, type Card } from '@/components/ui';
import { pick, useI18n } from '@/lib/i18n';

type Cat = { id: string; slug: string; name_en: string; name_ur: string | null; parent_id: string | null };
function Results({ q, first, sale, firstSort }: { q: string; first: string; sale: boolean; firstSort: string }) {
  const { t, locale } = useI18n();
  const ur = locale === 'ur';
  const [sort, setSort] = useState(firstSort || (q ? 'relevance' : 'popular'));
  const [cat, setCat] = useState(first);
  const cats = useApi<{ categories: Cat[] }>('/categories');
  const all = cats.data?.categories ?? [];
  const now = all.find((c) => c.slug === cat);
  const parent = now?.parent_id ? all.find((c) => c.id === now.parent_id) : now;
  const kids = parent ? all.filter((c) => c.parent_id === parent.id) : [];
  const row = parent && kids.length ? [parent, ...kids] : all.filter((c) => !c.parent_id);
  const { data, error, loading } = useApi<{ items: Card[]; correctedQuery?: string | null }>(`/search?q=${encodeURIComponent(q)}&limit=60&sort=${sort}${cat ? `&category=${cat}` : ''}${sale ? '&onSale=1' : ''}`);
  const title = q ? (ur ? `”${q}“ کے نتائج` : `Results for “${q}”`) : sale ? (ur ? 'رعایت والی چیزیں' : 'On sale') : now ? pick(locale, now.name_en, now.name_ur) : (ur ? 'تمام چیزیں' : 'All items');
  const name = (c: Cat) => pick(locale, c.name_en, c.name_ur);
  return (
    <div className="stack">
      <div className="shead"><h1>{title}</h1>
        <select className="sortsel" aria-label={ur ? 'ترتیب' : 'Sort'} value={sort} onChange={(e) => setSort(e.target.value)}>
          {q && <option value="relevance">{ur ? 'سب سے ملتا جلتا' : 'Best match'}</option>}
          <option value="popular">{ur ? 'مقبول' : 'Popular'}</option><option value="newest">{ur ? 'نیا سامان' : 'Newest'}</option>
          <option value="price_asc">{ur ? 'سستا پہلے' : 'Price: low to high'}</option><option value="price_desc">{ur ? 'مہنگا پہلے' : 'Price: high to low'}</option>
        </select></div>
      <div className="chips scroll">
        <button className={`chip${cat ? '' : ' on'}`} onClick={() => setCat('')}>{ur ? 'سب' : 'All'}</button>
        {row.map((c) => <button key={c.id} className={`chip${cat === c.slug ? ' on' : ''}`} onClick={() => setCat(c.slug)}>{name(c)}</button>)}
      </div>
      <Msg error={error} />
      {data?.correctedQuery && <div className="alert info">{ur ? <>”{q}“ نہیں ملا۔ <b>{data.correctedQuery}</b> کے نتائج دکھائے جا رہے ہیں۔</> : <>Nothing matched “{q}”. Showing results for <b>{data.correctedQuery}</b>.</>}</div>}
      {loading && !data ? <p className="muted">{t('loading')}</p> : data?.items.length ? <Grid items={data.items} />
        : data && <Empty icon="search" text={ur ? 'یہ چیز ابھی کسی دکان پر نہیں ملی۔' : 'No shop has this yet. Try a shorter word or another category.'} href="/categories" action={ur ? 'کیٹیگریز دیکھیں' : 'Browse categories'} />}
      {data?.items.length === 60 && <p className="muted">{ur ? 'مزید کے لیے کیٹیگری چنیں یا تلاش کریں۔' : 'Showing the first 60. Choose a category or search to narrow it down.'} <Link href="/categories">{ur ? 'کیٹیگریز' : 'Categories'}</Link></p>}
    </div>
  );
}
function Page() {
  const sp = useSearchParams();
  const q = sp.get('q') ?? '', c = sp.get('category') ?? '', sale = sp.get('sale') === '1', sort = sp.get('sort') ?? '';
  // a new search or category starts fresh
  return <Results key={`${q}|${c}|${sale}|${sort}`} q={q} first={c} sale={sale} firstSort={sort} />;
}
export default function SearchPage() { return <Suspense><Page /></Suspense>; }
