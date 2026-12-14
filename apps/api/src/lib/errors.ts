export type ErrorCode =
  | 'bad_request' | 'validation_failed' | 'unauthenticated' | 'mfa_required' | 'reauth_required'
  | 'forbidden' | 'not_found' | 'conflict' | 'feature_disabled' | 'rate_limited'
  | 'out_of_stock' | 'not_deliverable' | 'invalid_transition' | 'idempotency_conflict'
  | 'city_unavailable' | 'seller_unavailable' | 'checkout_disabled' | 'maintenance' | 'storage_unavailable' | 'payload_too_large' | 'internal';

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400, validation_failed: 422, unauthenticated: 401, mfa_required: 401, reauth_required: 401,
  forbidden: 403, not_found: 404, conflict: 409, feature_disabled: 403, rate_limited: 429,
  out_of_stock: 409, not_deliverable: 422, invalid_transition: 409, idempotency_conflict: 409,
  city_unavailable: 422, seller_unavailable: 422, checkout_disabled: 403, maintenance: 503, storage_unavailable: 503, payload_too_large: 413, internal: 500,
};

export class AppError extends Error {
  constructor(public code: ErrorCode, message: string, public details?: unknown) {
    super(message);
  }
  get status(): number { return STATUS[this.code]; }
}

export const fail = (code: ErrorCode, message: string, details?: unknown): never => {
  throw new AppError(code, message, details);
};
