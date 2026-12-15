// File storage inside PostgreSQL (table media_blobs), used on the cloud until Cloudflare R2 is switched on.
// Keeps the same keys as R2, so moving the files to R2 later changes no links.
import type { Db, ObjectBucket } from '../env';
import { fail } from './errors';

export function dbBucket(db: Db, bucket: 'public' | 'private', maxTotalBytes: number): ObjectBucket {
  return {
    async put(key, value, opts) {
      const data = typeof value === 'string' ? new TextEncoder().encode(value) : new Uint8Array(value as ArrayBuffer);
      const [t] = await db`SELECT coalesce(sum(byte_size), 0)::bigint AS used FROM media_blobs`;
      if (Number(t.used) + data.byteLength > maxTotalBytes)
        fail('storage_unavailable', 'Photo storage is full. The owner needs to switch on Cloudflare R2 for more photos.');
      await db`INSERT INTO media_blobs (bucket, storage_key, content_type, byte_size, data)
               VALUES (${bucket}, ${key}, ${opts?.httpMetadata?.contentType ?? 'application/octet-stream'}, ${data.byteLength}, ${data})
               ON CONFLICT (bucket, storage_key) DO UPDATE SET content_type = EXCLUDED.content_type, byte_size = EXCLUDED.byte_size, data = EXCLUDED.data`;
    },
    async get(key) {
      const [r] = await db`SELECT content_type, data FROM media_blobs WHERE bucket = ${bucket} AND storage_key = ${key}`;
      if (!r) return null;
      const d = r.data as Uint8Array;
      return { arrayBuffer: async () => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) as ArrayBuffer,
        httpMetadata: { contentType: r.content_type as string } };
    },
    async delete(key) { await db`DELETE FROM media_blobs WHERE bucket = ${bucket} AND storage_key = ${key}`; },
  };
}
