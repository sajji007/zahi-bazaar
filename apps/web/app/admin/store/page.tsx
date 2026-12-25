'use client';
// The owner's own shop, run from inside the admin side: open it, add products, see its orders and money.
import Link from '@/components/Link';
import { Suspense } from 'react';
import SellerCenter from '@/components/SellerCenter';
import { useApi } from '@/components/ui';

type S = { store: { slug: string; products: number; orders: number }; published: { data: { name: string; isActive: boolean } } | null; default: { name: string; isActive: boolean } };
export default function MyStore() {
  const d = useApi<S>('/admin/official-store').data, b = d?.published?.data ?? d?.default;
  return <div className="stack">
    {d && b && <div className={`card openbar ${b.isActive ? 'isopen' : 'isclosed'}`}><span><b>{b.name}</b> · {b.isActive ? 'customers ko nazar aa rahi hai' : 'abhi customers ko nazar nahi aa rahi'}</span>
      <span className="row"><Link className="btn ghost sm" href="/admin/official-store">{b.isActive ? 'Naam ya logo badlein' : 'Dukaan chalu karein'}</Link><Link className="btn ghost sm" href={`/store/${d.store.slug}`}>Dukaan dekhein</Link></span></div>}
    {d && d.store.products === 0 && <div className="alert info">Shuru karne ke liye <b>Saman</b> kholein aur pehli cheez daalein.</div>}
    <Suspense><SellerCenter official /></Suspense>
  </div>;
}
