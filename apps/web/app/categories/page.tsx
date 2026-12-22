'use client';
import Link from 'next/link';
import { useApi, Msg } from '@/components/ui';
import { CAT_ICON } from '@/components/Shell';
import { useI18n } from '@/lib/i18n';

type Cat = { id: string; slug: string; name_en: string; name_ur: string | null; parent_id: string | null };
export default function Categories() {
  const ur = useI18n().locale === 'ur';
  const { data, error } = useApi<{ categories: Cat[] }>('/categories');
  const name = (c: Cat) => (ur ? c.name_ur ?? c.name_en : c.name_en);
  const top = (data?.categories ?? []).filter((c) => !c.parent_id);
  return (
    <div className="stack">
      <h1>{ur ? 'کیٹیگریز' : 'Categories'}</h1>
      <Msg error={error} />
      <div className="catlist">{top.map((c, i) => {
        const kids = data!.categories.filter((x) => x.parent_id === c.id);
        return <div key={c.id} className="catrow">
          <Link href={`/search?category=${c.slug}`} className={`tcat t${i % 6}`}><span aria-hidden>{CAT_ICON[c.slug] ?? '🏷️'}</span>{name(c)}</Link>
          {kids.length > 0 && <div className="chips">{kids.map((k) => <Link key={k.id} className="chip" href={`/search?category=${k.slug}`}>{name(k)}</Link>)}</div>}
        </div>; })}</div>
    </div>
  );
}
