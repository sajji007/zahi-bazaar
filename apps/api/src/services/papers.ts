// The photos of identity papers are deleted as soon as they are not needed any more.
// The line in seller_documents stays (what kind, when, accepted or not), only the picture goes.
import type { Db, Env, Sql } from '../env';
import { flagEnabled } from './core';
import { getSetting } from './settings';

async function purge(db: Db, env: Env | undefined, rows: readonly Record<string, unknown>[]): Promise<number> {
  for (const r of rows) {
    await db`UPDATE seller_documents SET purged_at = now() WHERE id = ${r.id as string}`;
    // the same photo sent twice is stored once: it stays while another paper still needs it
    if ((await db`SELECT 1 FROM seller_documents WHERE storage_key = ${r.storage_key as string} AND purged_at IS NULL`).length) continue;
    await db`DELETE FROM media_assets WHERE storage_key = ${r.storage_key as string}`;
    await db`DELETE FROM media_blobs WHERE storage_key = ${r.storage_key as string}`;
    await env?.MEDIA_PRIVATE?.delete(r.storage_key as string);
  }
  return rows.length;
}
/** After a paper was accepted: every older one of the same kind goes. */
export async function purgeOlder(db: Db, env: Env, docId: string): Promise<number> {
  if (!(await flagEnabled(db, 'clean_documents'))) return 0;
  return purge(db, env, await db`SELECT o.id, o.storage_key FROM seller_documents d JOIN seller_documents o ON o.seller_id = d.seller_id AND o.doc_type = d.doc_type AND o.id <> d.id AND o.created_at < d.created_at
     WHERE d.id = ${docId} AND o.purged_at IS NULL`);
}
/** Rejected and removed shops: after the owner's number of days without any new step. */
export async function purgeClosedShops(sql: Sql, env?: Env): Promise<number> {
  const db = sql as unknown as Db;
  if (!(await flagEnabled(db, 'clean_documents'))) return 0;
  const days = Number(await getSetting(db, 'seller.docs_keep_days', {}, 90));
  return purge(db, env, await db`SELECT d.id, d.storage_key FROM seller_documents d JOIN sellers s ON s.id = d.seller_id
     WHERE s.status IN ('rejected','removed') AND d.purged_at IS NULL
       AND greatest((SELECT max(x.created_at) FROM seller_documents x WHERE x.seller_id = s.id),
                    (SELECT max(a.created_at) FROM audit_logs a WHERE a.entity_type = 'seller' AND a.entity_id::text = s.id::text AND a.action IN ('seller.reject','seller.remove'))) < now() - make_interval(days => ${days}) LIMIT 200`);
}
