import type { MetadataRoute } from 'next';
export default function robots(): MetadataRoute.Robots {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://bazaar.zahi.pk';
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/seller', '/rider', '/cart', '/orders', '/track', '/account', '/login', '/register', '/forgot', '/delete-account'] }], sitemap: `${site}/sitemap.xml` };
}
