// Sales report for one shop or the whole platform, over the last N days (days counted in Pakistan time).
import type { Db } from '../env';

export async function salesReport(db: Db, o: { sellerId?: string; days: number }) {
  const seller = o.sellerId ?? null;
  const since = db`(date_trunc('day', now() AT TIME ZONE 'Asia/Karachi') - make_interval(days => ${o.days - 1})) AT TIME ZONE 'Asia/Karachi'`;
  const [[tot], perDay, top, shops] = await Promise.all([
    db`SELECT count(*) FILTER (WHERE status NOT IN ('cancelled','returned'))::int AS orders,
              coalesce(sum(items_total) FILTER (WHERE status NOT IN ('cancelled','returned')), 0)::bigint AS sales,
              coalesce(sum(commission_total) FILTER (WHERE status NOT IN ('cancelled','returned')), 0)::bigint AS commission,
              count(*) FILTER (WHERE status IN ('delivered','completed'))::int AS delivered, count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled
         FROM seller_orders WHERE created_at >= ${since} AND (${seller}::uuid IS NULL OR seller_id = ${seller}::uuid)`,
    db`SELECT to_char(created_at AT TIME ZONE 'Asia/Karachi', 'YYYY-MM-DD') AS day, count(*)::int AS orders, coalesce(sum(items_total), 0)::bigint AS sales,
              coalesce(sum(commission_total), 0)::bigint AS commission
         FROM seller_orders WHERE created_at >= ${since} AND status NOT IN ('cancelled','returned') AND (${seller}::uuid IS NULL OR seller_id = ${seller}::uuid)
        GROUP BY 1 ORDER BY 1`,
    db`SELECT oi.title_snapshot AS title, sum(oi.qty - oi.cancelled_qty)::int AS qty, sum(oi.line_total)::bigint AS amount
         FROM order_items oi JOIN seller_orders so ON so.id = oi.seller_order_id
        WHERE so.created_at >= ${since} AND so.status NOT IN ('cancelled','returned') AND (${seller}::uuid IS NULL OR so.seller_id = ${seller}::uuid)
        GROUP BY 1 ORDER BY qty DESC, amount DESC LIMIT 5`,
    seller ? Promise.resolve([]) : db`SELECT st.name, count(*)::int AS orders, coalesce(sum(so.items_total), 0)::bigint AS sales, coalesce(sum(so.commission_total), 0)::bigint AS commission
         FROM seller_orders so JOIN stores st ON st.id = so.store_id
        WHERE so.created_at >= ${since} AND so.status NOT IN ('cancelled','returned') GROUP BY st.name ORDER BY sales DESC LIMIT 5`,
  ]);
  return { days: o.days, totals: tot, perDay, topProducts: top, topShops: shops };
}
