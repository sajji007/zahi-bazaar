'use client';
import Link from 'next/link';
import { rs } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Msg, useApi } from '@/components/ui';

export default function Orders() {
  const { t } = useI18n();
  const { data, error } = useApi<{ orders: { id: string; order_number: string; status: string; grand_total: number; placed_at: string; shipments: number }[] }>('/orders');
  return (
    <div className="stack">
      <h1>{t('orders')}</h1>
      <Msg error={error} />
      <table><thead><tr><th>Order</th><th>Date</th><th>Status</th><th>Total</th></tr></thead><tbody>
        {data?.orders.map((o) => <tr key={o.id}><td><Link href={`/orders/${o.id}`}>{o.order_number}</Link></td><td>{new Date(o.placed_at).toLocaleString()}</td>
          <td><span className="badge">{o.status}</span></td><td>{rs(o.grand_total)}</td></tr>)}
      </tbody></table>
    </div>
  );
}
