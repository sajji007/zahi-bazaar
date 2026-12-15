// Development-only object storage on the local disk (Node). Production uses Cloudflare R2 bindings.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import type { ObjectBucket } from '../env';

export function fsBucket(root: string): ObjectBucket {
  const base = resolve(root);
  const path = (key: string) => {
    const p = resolve(join(base, key));
    if (!p.startsWith(base + sep)) throw new Error('invalid key'); // sep: '\\' on Windows, '/' elsewhere
    return p;
  };
  return {
    async put(key, value, opts) {
      const p = path(key);
      await mkdir(dirname(p), { recursive: true });
      await writeFile(p, typeof value === 'string' ? value : new Uint8Array(value as ArrayBuffer));
      await writeFile(p + '.type', opts?.httpMetadata?.contentType ?? 'application/octet-stream');
    },
    async get(key) {
      try {
        const data = await readFile(path(key));
        const type = await readFile(path(key) + '.type', 'utf8').catch(() => 'application/octet-stream');
        return { arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, httpMetadata: { contentType: type } };
      } catch { return null; }
    },
    async delete(key) { await rm(path(key), { force: true }); await rm(path(key) + '.type', { force: true }); },
  };
}

/** In-memory bucket for tests. */
export function memoryBucket(): ObjectBucket & { keys(): string[] } {
  const m = new Map<string, { data: Uint8Array; type?: string }>();
  return {
    async put(key, value, opts) { m.set(key, { data: typeof value === 'string' ? new TextEncoder().encode(value) : new Uint8Array(value as ArrayBuffer), type: opts?.httpMetadata?.contentType }); },
    async get(key) { const v = m.get(key); return v ? { arrayBuffer: async () => v.data.slice().buffer as ArrayBuffer, httpMetadata: { contentType: v.type } } : null; },
    async delete(key) { m.delete(key); },
    keys: () => [...m.keys()],
  };
}
