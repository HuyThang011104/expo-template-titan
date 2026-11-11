/**
 * Success envelope returned by the backend.
 *
 * Generated functions return this shape; unwrap it exactly once at the
 * entity API boundary before mapping DTOs to domain models.
 */

export type ApiEnvelope<T> = {
  success: boolean;
  statusCode: number;
  path: string;
  timestamp: string;
  data: T;
};

export function unwrapApiEnvelope<T>(body: ApiEnvelope<T>): T {
  return body.data;
}

/** True when `payload` is a backend success envelope. */
export function isApiEnvelope<T>(payload: unknown): payload is ApiEnvelope<T> {
  return (
    payload !== null &&
    typeof payload === "object" &&
    "data" in payload &&
    (payload as { success?: unknown }).success === true
  );
}

/**
 * Unwrap one envelope at the entity API boundary.
 * Returns `null` for a non-envelope payload (caller logs + rejects).
 */
export function unwrapData<T>(payload: unknown): T | null {
  return isApiEnvelope<T>(payload) ? payload.data : null;
}
