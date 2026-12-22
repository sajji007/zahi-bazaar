'use client';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Msg, useApi } from '@/components/ui';
import { OrderView, type OrderData } from '@/components/OrderView';

function Detail() {
  const { id } = useParams<{ id: string }>();
  const fresh = useSearchParams().get('new') === '1';
  const { data, error, reload } = useApi<OrderData>(`/orders/${id}`);
  if (error) return <Msg error={error} />;
  return data ? <OrderView data={data} reload={reload} own fresh={fresh} /> : null;
}
export default function Page() { return <Suspense><Detail /></Suspense>; }
