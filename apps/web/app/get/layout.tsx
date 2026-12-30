import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { pageMeta, seo } from '@/lib/seo';
export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  return (await seo())?.texts ? pageMeta('/get', 'Zahi Bazaar App for Android', 'Get the Zahi Bazaar app for Android: shopping with cash on delivery, and apps for shops and riders.') : { alternates: { canonical: '/get' } };
}
export default function Layout({ children }: { children: ReactNode }) { return children; }
