import type { Context } from 'hono';
import { z, type ZodTypeAny } from 'zod';
import type { AppVars, Sql, Tx } from '../env';
import { AppError } from '../lib/errors';

export type C = Context<{ Variables: AppVars }>;
export const uuid = z.string().uuid();
export const paisa = z.number().int().min(0).max(100_000_000_000);
export const slug = z.string().min(2).max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export async function body<T extends ZodTypeAny>(c: C, schema: T): Promise<z.infer<T>> {
  // 2.5 MB covers the largest real request (a 2000-row product file); anything bigger is refused before it is read into checks
  if (Number(c.req.header('content-length') ?? '0') > 2_500_000) throw new AppError('payload_too_large', 'The request is too large');
  let json: unknown;
  try { json = await c.req.json(); } catch { throw new AppError('bad_request', 'Request body must be valid JSON'); }
  return schema.parse(json);
}

type Undefault<T> = T extends z.ZodDefault<infer I> ? I : T;
/** The "change some fields" version of a schema: every field optional and WITHOUT its default, so a field that was not sent is never reset. */
export function patchOf<S extends z.ZodRawShape>(o: z.ZodObject<S>): z.ZodObject<{ [K in keyof S]: z.ZodOptional<Undefault<S[K]> & z.ZodType> }> {
  const shape = Object.fromEntries(Object.entries(o.shape).map(([k, f]) => [k, (f instanceof z.ZodDefault ? f.unwrap() as z.ZodType : f as z.ZodType).optional()]));
  return (o.def.catchall instanceof z.ZodNever ? z.object(shape).strict() : z.object(shape)) as never;
}

export function page(c: C) {
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') ?? 20) || 20));
  const pageNo = Math.max(1, Number(c.req.query('page') ?? 1) || 1);
  return { limit, offset: (pageNo - 1) * limit, page: pageNo };
}

export function param(c: C, name: string): string {
  const v = c.req.param(name);
  if (!v || !uuid.safeParse(v).success) throw new AppError('not_found', 'Not found');
  return v;
}

export function inTx<T>(c: C, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (c.get('db') as Sql).begin(fn as (tx: Tx) => Promise<T>) as Promise<T>;
}

/** Secret used to derive delivery/pickup confirmation codes (never stored). */
export const codeSecret = (c: C) => `${c.get('env').JWT_SECRET}:delivery-codes`;

export function toSlug(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';
}

/** Serialises rows; bigint columns already arrive as JS numbers or bigint — normalise bigint to number. */
export function j(v: unknown): unknown {
  if (typeof v === 'bigint') return Number(v);
  if (Array.isArray(v)) return v.map(j);
  if (v && typeof v === 'object' && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, j(x)]));
  return v;
}
