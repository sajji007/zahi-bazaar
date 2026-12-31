import type { Metadata } from 'next';
import HomePage from '@/components/HomePage';
import { JsonLd, PageText } from '@/components/PageText';
import { pageMeta, seo } from '@/lib/seo';
import { SITE } from '@/lib/server-api';
export const dynamic = 'force-dynamic';   // the owner's words and switches count at once, without a new build
export async function generateMetadata(): Promise<Metadata> {
  const s = await seo();
  if (!s?.texts || !s.homeTitle) return { alternates: { canonical: '/' } };
  const m = pageMeta('/', s.homeTitle, s.homeDescription);
  return { ...m, title: { absolute: s.homeTitle } };
}
/** Tells search engines who runs this website: the brand, its logo and its pages elsewhere. */
export default async function Page() {
  const s = await seo();
  const ld = s?.brand ? { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', '@id': `${SITE}/#brand`, name: 'Zahi Bazaar', alternateName: 'زاہی بازار', url: `${SITE}/`, logo: `${SITE}/brand/icon-512.png`, ...(s.social.length ? { sameAs: s.social } : {}) },
    { '@type': 'WebSite', '@id': `${SITE}/#website`, name: 'Zahi Bazaar', alternateName: ['زاہی بازار', 'ZahiBazaar', 'zahi.pk'], url: `${SITE}/`, publisher: { '@id': `${SITE}/#brand` } }] } : null;
  return <>{ld && <JsonLd data={ld} />}<HomePage />{s?.pageText && <PageText words={s.homeText} cats={s.categories} />}</>;
}
