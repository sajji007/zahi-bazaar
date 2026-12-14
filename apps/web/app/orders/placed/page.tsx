'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
function Placed() {
  const n = useSearchParams().get('n');
  return <div className="card"><h1>Order placed ✓</h1><p>Your order number is <b>{n}</b>. The seller will confirm it shortly. Keep your phone on: you will be called before delivery.</p></div>;
}
export default function Page() { return <Suspense><Placed /></Suspense>; }
