import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { pageMeta, seo } from '@/lib/seo';
export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  return (await seo())?.texts ? pageMeta('/categories', 'Categories: Grocery, Mobiles, Fashion, Electronics', 'Every category of Zahi Bazaar (زاہی بازار): grocery, mobiles, electronics, fashion, home and more, with cash on delivery in Pakistan.') : { alternates: { canonical: '/categories' } };
}
export default function Layout({ children }: { children: ReactNode }) { return children; }
