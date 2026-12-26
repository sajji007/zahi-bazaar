import type postgres from 'postgres';

/** Minimal R2 bucket surface we use (keeps the code testable without Workers types). */
export interface ObjectBucket {
  put(key: string, value: ArrayBuffer | Uint8Array | string, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string } } | null>;
  delete(key: string): Promise<void>;
}

export interface Env {
  APP_ENV: 'development' | 'test' | 'staging' | 'production';
  DATABASE_URL?: string;
  HYPERDRIVE?: { connectionString: string };
  JWT_SECRET: string;
  DATA_ENCRYPTION_KEY: string;            // 32 bytes base64url, encrypts settlement details + MFA secrets
  CORS_ORIGINS?: string;                  // comma separated
  OTP_PROVIDER?: string;                  // 'dev_console' (development only) | 'none' | future: 'sms_provider'
  EMAIL_PROVIDER?: string;                // 'brevo' | 'resend' | 'dev_console' (development only) | unset = no emails
  EMAIL_API_KEY?: string;                 // secret of that company
  EMAIL_FROM?: string;                    // "Zahi Bazaar <no-reply@zahi.pk>"
  GOOGLE_CLIENT_ID?: string;              // log in with Google: both from Google Cloud, or the button is not shown
  GOOGLE_CLIENT_SECRET?: string;          // secret
  GOOGLE_AUTH_URL?: string;               // development and tests only: a stand-in for Google
  GOOGLE_TOKEN_URL?: string;
  MAIL_TEST_URL?: string;                 // the same for the email companies
  PUBLIC_MEDIA_BASE_URL?: string;
  MEDIA_PUBLIC?: ObjectBucket;            // R2 public product images
  MEDIA_PRIVATE?: ObjectBucket;           // R2 private documents (seller CNIC, receipts)
  MEDIA_FALLBACK?: string;                // 'database': without R2, keep uploads in PostgreSQL (media_blobs), see lib/db-bucket.ts
  MEDIA_DB_MAX_MB?: string;               // total size cap for that fallback (default 300 MB of the free 500 MB database)
  PASSWORD_HASH_ITERATIONS?: string;      // staging only (free Workers CPU limit); production always uses 100k
}

export type Sql = postgres.Sql<Record<string, unknown>>;
export type Tx = postgres.TransactionSql<Record<string, unknown>>;
export type Db = Sql | Tx;

export interface RoleGrant {
  role: string;
  cityId: string | null;
  sellerId: string | null;
  requiresMfa: boolean;
  permissions: string[];
}

export interface Principal {
  userId: string;
  sessionId: string;
  mfaVerified: boolean;
  reauthAt: Date | null;
  reauthMinutes?: number;                 // from Settings Center: security.reauth_minutes
  fullName: string;
  grants: RoleGrant[];
}

export type AppVars = {
  db: Sql;
  env: Env;
  requestId: string;
  principal: Principal | null;
};

export function assertEnv(env: Env): void {
  const problems: string[] = [];
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
  if (!env.DATA_ENCRYPTION_KEY) problems.push('DATA_ENCRYPTION_KEY is required');
  if (!env.DATABASE_URL && !env.HYPERDRIVE) problems.push('DATABASE_URL or HYPERDRIVE binding is required');
  if (env.APP_ENV === 'production' && env.OTP_PROVIDER === 'dev_console')
    problems.push('dev_console OTP provider is not allowed in production');
  if (problems.length) throw new Error('Invalid configuration: ' + problems.join('; '));
}
