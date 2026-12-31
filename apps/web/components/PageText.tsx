// The owner's text at the bottom of a page, in English and Urdu, with links to the categories. Made on the server, so search engines read it too.
import Link from '@/components/Link';
import type { SeoCat, Words } from '@/lib/seo';

/** Parts are divided by an empty line; the first line of a part is its heading. Always shown as text, never run as HTML. */
const parts = (t: string) => t.replace(/\r/g, '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => { const [head, ...rest] = p.split('\n'); return { head, body: rest.join('\n').trim() }; });
export function PageText({ words, cats, now }: { words: Words; cats: SeoCat[]; now?: string }) {
  if (!words.en && !words.ur) return null;
  return <section className="pagetext" aria-label="About this page">
    {([['en', 'ltr', words.en], ['ur', 'rtl', words.ur]] as const).map(([lang, dir, text]) => text && <div key={lang} lang={lang} dir={dir}>{parts(text).map((p, i) => <div key={i}><h2>{p.head}</h2>{p.body && <p>{p.body}</p>}</div>)}</div>)}
    <nav aria-label="Categories">{cats.filter((c) => !c.parent_id && c.slug !== now).map((c) => <Link key={c.id} href={`/search?category=${c.slug}`}>{c.name_en}{c.name_ur ? <> <span lang="ur">{c.name_ur}</span></> : null}</Link>)}</nav>
  </section>;
}
export const JsonLd = ({ data }: { data: unknown }) => <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
