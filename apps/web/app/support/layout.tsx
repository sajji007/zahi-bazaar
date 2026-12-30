import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { pageMeta, seo } from '@/lib/seo';
export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  return (await seo())?.texts ? pageMeta('/support', 'Help and Support', 'Help with an order, a return or your account on Zahi Bazaar.') : { alternates: { canonical: '/support' } };
}
export default function Layout({ children }: { children: ReactNode }) { return children; }
