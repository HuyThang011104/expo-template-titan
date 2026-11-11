/**
 * Canonical `shared/api` error. All network/timeout/parse/HTTP failures map here.
 * `status: null` without an HTTP response; messages never carry secrets.
 */

export type ApiErrorCode =
  | "NETWORK"
  | "TIMEOUT"
  | "HTTP"
  | "PARSE"
  | "UNAUTHORIZED"
  /** Caller aborted the request (e.g. app backgrounded during upload). */
  | "ABORTED";

type ApiErrorOptions = {
  status: number | null;
  code: ApiErrorCode;
  url: string;
  message: string;
  /** Parsed from `metadata.retryAfterSeconds` or the `Retry-After` header. */
  retryAfterSeconds?: number | null;
  /** Backend error code such as `MEDIA.RATE_LIMITED`, when provided. */
  serverCode?: string | null;
};

export class ApiError extends Error {
  readonly status: number | null;
  readonly code: ApiErrorCode;
  readonly url: string;
  readonly retryAfterSeconds: number | null;
  readonly serverCode: string | null;

  constructor({
    status,
    code,
    url,
    message,
    retryAfterSeconds = null,
    serverCode = null,
  }: ApiErrorOptions) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.url = url;
    this.retryAfterSeconds = retryAfterSeconds;
    this.serverCode = serverCode;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
