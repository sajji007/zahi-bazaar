import type { MetadataRoute } from 'next';
export default function sitemap(): MetadataRoute.Sitemap {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://bazaar.zahi.pk';
  return ['', '/search', '/legal/terms', '/legal/privacy', '/legal/returns', '/seller'].map((p) => ({ url: `${site}${p}`, changeFrequency: 'daily' }));
}
