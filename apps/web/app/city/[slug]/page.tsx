import CityView from '@/components/CityView';
import { JsonLd, PageText } from '@/components/PageText';
import { crumbs, fillText, seo } from '@/lib/seo';
import { serverApi, SITE } from '@/lib/server-api';
type City = { id: string; slug: string; name_en: string; name_ur: string | null; launch_state: string };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params, [s, d] = await Promise.all([seo(), serverApi<{ cities: City[] }>('/cities')]), c = d?.cities.find((x) => x.slug === slug) ?? null;
  return <>{c && s?.brand && <JsonLd data={crumbs(SITE, [['Zahi Bazaar', '/'], [c.name_en, `/city/${slug}`]])} />}<CityView first={c} />
    {/* a city that is not open yet must not promise orders */}{c && c.launch_state !== 'coming_soon' && c.launch_state !== 'paused' && s?.pageText && <PageText words={fillText(s.cityText, c.name_en, c.name_ur)} cats={s.categories} />}</>;
}
