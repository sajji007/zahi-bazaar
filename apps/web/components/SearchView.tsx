'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from '@/components/Link';
import { useSearchParams } from 'next/navigation';
import { Empty, Grid, Msg, useApi, type Card } from '@/components/ui';
import { pick, useI18n } from '@/lib/i18n';
import { useSetting } from '@/lib/flags';

type Cat = { id: string; slug: string; name_en: string; name_ur: string | null; parent_id: string | null };
type Filters = { brands: { slug: string; name: string; n: number }[]; prices: number[]; condition: boolean; pta: boolean };
function Results({ q, first, sale, firstSort, firstBrand, known }: { known: Cat[]; q: string; first: string; sale: boolean; firstSort: string; firstBrand: string }) {
  const { t, locale } = useI18n();
  const ur = locale === 'ur';
  const [sort, setSort] = useState(firstSort || (q ? 'relevance' : 'popular'));
  const [cat, setCat] = useState(first);
  const [box, setBox] = useState({ min: '', max: '' }), [range, setRange] = useState({ min: '', max: '' });
  const paisa = (v: string) => (Number(v) > 0 ? Math.round(Number(v) * 100) : 0);
  const price = `${paisa(range.min) ? `&minPrice=${paisa(range.min)}` : ''}${paisa(range.max) ? `&maxPrice=${paisa(range.max)}` : ''}`;
  const [brand, setBrand] = useState(firstBrand), [cond, setCond] = useState(''), [pta, setPta] = useState(false), [filters, setFilters] = useState<Filters | null>(null);
  const more = `${brand ? `&brand=${brand}` : ''}${cond ? `&condition=${cond}` : ''}${pta ? '&pta=1' : ''}`;
  const per = Math.min(60, Math.max(8, Number(useSetting('website.products_per_page')) || 24)), [show, setShow] = useState(1);
  useEffect(() => setShow(1), [cat, sort, price, more]);
  const cats = useApi<{ categories: Cat[] }>('/categories');
  const all = cats.data?.categories ?? known;   // the server already knows the names, so the heading is right from the first moment
  const now = all.find((c) => c.slug === cat);
  const parent = now?.parent_id ? all.find((c) => c.id === now.parent_id) : now;
  const kids = parent ? all.filter((c) => c.parent_id === parent.id) : [];
  const row = parent && kids.length ? [parent, ...kids] : all.filter((c) => !c.parent_id);
  const { data, error, loading } = useApi<{ items: Card[]; city?: string | null; hasMore?: boolean; correctedQuery?: string | null; filters?: Filters | null }>(`/search?q=${encodeURIComponent(q)}&limit=${Math.min(100, per * show)}${price}${more}&sort=${sort}${cat ? `&category=${cat}` : ''}${sale ? '&onSale=1' : ''}`);
  useEffect(() => { if (data) setFilters(data.filters ?? null); }, [data]);
  const pickCat = (c: string) => { setCat(c); setBrand(''); setCond(''); setPta(false); };
  // "Rs 10,000 to 20,000": the owner's steps for this category
  const steps = (filters?.prices ?? []).map((p, i, l) => ({ min: i ? String(l[i - 1]) : '', max: String(p) })).concat(filters?.prices.length ? [{ min: String(filters.prices.at(-1)), max: '' }] : []), num = (x: string) => Number(x).toLocaleString('en-PK');
  const setStep = (r: { min: string; max: string }) => { const same = range.min === r.min && range.max === r.max, n = same ? { min: '', max: '' } : r; setRange(n); setBox(n); };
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
        <button className={`chip${cat ? '' : ' on'}`} onClick={() => pickCat('')}>{ur ? 'سب' : 'All'}</button>
        {row.map((c) => <button key={c.id} className={`chip${cat === c.slug ? ' on' : ''}`} onClick={() => pickCat(c.slug)}>{name(c)}</button>)}
      </div>
      {filters?.condition && <div className="seg wide" role="group" aria-label={ur ? 'نیا یا استعمال شدہ' : 'New or used'}>{([['', ur ? 'سب' : 'All'], ['new', ur ? 'نیا' : 'New'], ['used', ur ? 'استعمال شدہ' : 'Used']] as const).map(([k, l]) => <button key={k} type="button" className={cond === k ? 'on' : ''} aria-pressed={cond === k} onClick={() => setCond(k)}>{l}</button>)}</div>}
      {(filters?.pta || (filters?.brands.length ?? 0) > 0 || brand) && <div className="chips scroll" role="group" aria-label={ur ? 'برانڈ' : 'Brand'}>{filters?.pta && <button type="button" className={`chip${pta ? ' on' : ''}`} aria-pressed={pta} onClick={() => setPta(!pta)}>{ur ? 'پی ٹی اے منظور شدہ' : 'PTA approved'}</button>}
        {brand && !filters?.brands.some((b) => b.slug === brand) && <button type="button" className="chip on" onClick={() => setBrand('')}>{brand.replaceAll('-', ' ')} ×</button>}
        {filters?.brands.map((b) => <button key={b.slug} type="button" className={`chip${brand === b.slug ? ' on' : ''}`} aria-pressed={brand === b.slug} onClick={() => setBrand(brand === b.slug ? '' : b.slug)}>{b.name} {b.n}</button>)}</div>}
      {steps.length > 0 && <div className="chips scroll" role="group" aria-label={ur ? 'قیمت' : 'Price'}>{steps.map((r) => <button key={r.min + '-' + r.max} type="button" className={`chip${range.min === r.min && range.max === r.max ? ' on' : ''}`} onClick={() => setStep(r)}>{!r.min ? (ur ? `${num(r.max)} تک` : `Up to Rs ${num(r.max)}`) : !r.max ? (ur ? `${num(r.min)} سے اوپر` : `Above Rs ${num(r.min)}`) : <span dir="ltr">{num(r.min)} – {num(r.max)}</span>}</button>)}</div>}
      {!steps.length && <form className="row" onSubmit={(e) => { e.preventDefault(); setRange(box); }}><input style={{ width: 110 }} inputMode="numeric" aria-label={ur ? 'کم از کم قیمت' : 'Lowest price'} placeholder={ur ? 'کم سے کم' : 'Rs from'} value={box.min} onChange={(e) => setBox({ ...box, min: e.target.value })} />
        <input style={{ width: 110 }} inputMode="numeric" aria-label={ur ? 'زیادہ سے زیادہ قیمت' : 'Highest price'} placeholder={ur ? 'زیادہ سے زیادہ' : 'Rs to'} value={box.max} onChange={(e) => setBox({ ...box, max: e.target.value })} /><button className="btn ghost">{ur ? 'قیمت لگائیں' : 'Set price'}</button></form>}
      <Msg error={error} />
      {data && data.city === null && data.items.length > 0 && <div className="alert info">{ur ? 'اوپر سے اپنا شہر چنیں تاکہ صرف وہ سامان نظر آئے جو آپ تک پہنچ سکتا ہے۔' : 'Choose your city at the top to see only what can be delivered to you.'}</div>}
      {data?.correctedQuery && <div className="alert info">{ur ? <>”{q}“ نہیں ملا۔ <b>{data.correctedQuery}</b> کے نتائج دکھائے جا رہے ہیں۔</> : <>Nothing matched “{q}”. Showing results for <b>{data.correctedQuery}</b>.</>}</div>}
      {loading && !data ? <p className="muted">{t('loading')}</p> : data?.items.length ? <Grid items={data.items} />
        : data && <Empty icon="search" text={ur ? 'یہ چیز ابھی کسی دکان پر نہیں ملی۔' : 'No shop has this yet. Try a shorter word or another category.'} href="/categories" action={ur ? 'کیٹیگریز دیکھیں' : 'Browse categories'} />}
      {data?.hasMore && (per * show < 100 ? <button className="btn ghost big" disabled={loading} onClick={() => setShow(show + 1)}>{ur ? 'مزید دیکھیں' : 'Show more'}</button>
        : <p className="muted">{ur ? 'مزید کے لیے کیٹیگری چنیں یا تلاش کریں۔' : 'Choose a category or search to narrow it down.'} <Link href="/categories">{ur ? 'کیٹیگریز' : 'Categories'}</Link></p>)}
    </div>
  );
}
function Page({ cats }: { cats: Cat[] }) {
  const sp = useSearchParams();
  const q = sp.get('q') ?? '', c = sp.get('category') ?? '', sale = sp.get('sale') === '1', sort = sp.get('sort') ?? '', brand = sp.get('brand') ?? '';
  // a new search or category starts fresh
  return <Results known={cats} key={`${q}|${c}|${sale}|${sort}|${brand}`} q={q} first={c} sale={sale} firstSort={sort} firstBrand={brand} />;
}
export default function SearchPage({ cats = [] }: { cats?: Cat[] }) { return <Suspense><Page cats={cats} /></Suspense>; }
