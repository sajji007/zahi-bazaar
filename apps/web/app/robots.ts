import type { MetadataRoute } from 'next';
export default function robots(): MetadataRoute.Robots {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://bazaar.zahi.pk';
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/seller', '/rider', '/cart', '/orders', '/login', '/register'] }], sitemap: `${site}/sitemap.xml` };
}
