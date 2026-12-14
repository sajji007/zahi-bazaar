import postgres from 'postgres';
import type { Env, Sql } from '../env';

function safeNumber(x: string): number {
  const n = Number(x);
  if (!Number.isSafeInteger(n)) throw new Error(`int8 value ${x} exceeds the safe integer range`);
  return n;
}

export function createSql(connectionString: string, opts: { max?: number } = {}): Sql {
  return postgres(connectionString, {
    max: opts.max ?? 10,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: true,
    // int8 and numeric -> JS number. Money is integer paisa, far below 2^53; fail loudly if that ever breaks.
    types: {
      int8: { to: 20, from: [20], serialize: (x: number | bigint) => String(x), parse: safeNumber },
      numeric: { to: 1700, from: [1700], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
    } as never,
    transform: { undefined: null },
    onnotice: () => {},
  }) as unknown as Sql;
}

export function connectionStringFor(env: Env): string {
  if (env.HYPERDRIVE) return env.HYPERDRIVE.connectionString;
  if (env.DATABASE_URL) return env.DATABASE_URL;
  throw new Error('no database configured');
}
