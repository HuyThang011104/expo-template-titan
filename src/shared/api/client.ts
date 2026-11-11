/**
 * Shared HTTP client.
 *
 * - Base URL from `env.apiUrl`; 10s `AbortController` timeout maps to TIMEOUT.
 * - Errors become `ApiError`; logs carry path/status/code only, never tokens.
 * - `auth: true` (default) routes through `createAuthFetch`; `auth: false`
 *   calls `fetchImpl` directly. Callers validate responses; no `any`, no zod.
 */

import { env } from "../config/env";
import { logger } from "../observability/logger";
import { createAuthFetch } from "./auth-middleware";
import { ApiError } from "./errors";
import { createMockFetch } from "./mock-handlers";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type RequestOptions = {
  method?: HttpMethod;
  headers?: Record<string, string>;
  /** Object becomes `JSON.stringify` output (+ `Content-Type`); strings pass through. */
  body?: unknown;
  timeoutMs?: number;
  /**
   * Caller-owned abort signal, composed with `timeoutMs`. Aborting it rejects
   * with `ABORTED` (callers keep the draft); the internal timeout still maps
   * to `TIMEOUT`.
   */
  signal?: AbortSignal;
  /** Defaults to `true` — attaches Bearer and refreshes once on 401. */
  auth?: boolean;
  /**
   * Injected for tests + mocks. Never monkey-patch the global.
   * Defaults to the in-app mock backend when `EXPO_PUBLIC_API_MOCK=true`.
   */
  fetchImpl?: typeof fetch;
};

const DEFAULT_TIMEOUT_MS = 10_000;

let mockFetch: typeof fetch | null = null;

/** Singleton mock backend for E2E builds. Stateless — safe to share. */
function getMockFetch(): typeof fetch {
  if (!mockFetch) mockFetch = createMockFetch();
  return mockFetch;
}

function joinUrl(path: string): string {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${env.apiUrl}${suffix}`;
}

function parseJsonBody(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function numberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

function extractServerCode(body: unknown): string | null {
  const record = asRecord(body);
  if (!record) return null;
  if (typeof record.code === "string") return record.code;
  const error = asRecord(record.error);
  return error && typeof error.code === "string" ? error.code : null;
}

function extractRetryAfterSeconds(
  body: unknown,
  header: string | null,
): number | null {
  const record = asRecord(body);
  if (record) {
    const metadata = asRecord(record.metadata);
    const fromMetadata = numberOrNull(metadata?.retryAfterSeconds);
    if (fromMetadata !== null) return fromMetadata;
    const error = asRecord(record.error);
    const errorMetadata = asRecord(error?.metadata);
    const fromError = numberOrNull(errorMetadata?.retryAfterSeconds);
    if (fromError !== null) return fromError;
    const direct = numberOrNull(record.retryAfterSeconds);
    if (direct !== null) return direct;
  }
  if (header !== null) {
    const seconds = numberOrNull(header);
    if (seconds !== null) return seconds;
    const date = Date.parse(header);
    if (Number.isFinite(date)) {
      return Math.max(0, Math.ceil((date - Date.now()) / 1000));
    }
  }
  return null;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    method = "GET",
    headers,
    body,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal: externalSignal,
    auth = true,
    fetchImpl = env.apiMock ? getMockFetch() : globalThis.fetch,
  } = options;

  const url = joinUrl(path);
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = (): void => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const requestHeaders: Record<string, string> = { ...(headers ?? {}) };
    let requestBody: string | FormData | undefined;
    if (body !== undefined) {
      if (typeof body === "string") {
        requestBody = body;
      } else if (typeof FormData !== "undefined" && body instanceof FormData) {
        // Multipart upload: fetch sets the boundary itself, never JSON-encode.
        requestBody = body;
      } else {
        if (requestHeaders["Content-Type"] === undefined) {
          requestHeaders["Content-Type"] = "application/json";
        }
        requestBody = JSON.stringify(body);
      }
    }

    const init: RequestInit = { method, headers: requestHeaders, signal: controller.signal };
    if (requestBody !== undefined) {
      init.body = requestBody;
    }

    const doFetch = auth ? createAuthFetch({ fetchImpl }) : fetchImpl;

    let response: Response;
    try {
      response = await doFetch(url, init);
    } catch (error) {
      if (controller.signal.aborted) {
        if (!timedOut) {
          throw new ApiError({
            status: null,
            code: "ABORTED",
            url: path,
            message: `[api] Request aborted: ${method} ${path}`,
          });
        }
        throw new ApiError({
          status: null,
          code: "TIMEOUT",
          url: path,
          message: `[api] Request timed out: ${method} ${path}`,
        });
      }
      if (error instanceof ApiError) throw error;
      throw new ApiError({
        status: null,
        code: "NETWORK",
        url: path,
        message: `[api] Network request failed: ${method} ${path}`,
      });
    }

    const text = await response.text();

    if (!response.ok) {
      const code = response.status === 401 ? "UNAUTHORIZED" : "HTTP";
      const errorBody = parseJsonBody(text);
      logger.warn("[api] request failed", { url: path, status: response.status, code });
      throw new ApiError({
        status: response.status,
        code,
        url: path,
        message: `[api] Request failed: ${method} ${path} -> ${response.status}`,
        serverCode: extractServerCode(errorBody),
        retryAfterSeconds: extractRetryAfterSeconds(
          errorBody,
          response.headers.get("Retry-After"),
        ),
      });
    }

    if (text === "") {
      return undefined as unknown as T;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      logger.warn("[api] parse failed", { url: path });
      throw new ApiError({
        status: null,
        code: "PARSE",
        url: path,
        message: `[api] Invalid JSON response: ${method} ${path}`,
      });
    }
    return parsed as T;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

type BodyOptions = Omit<RequestOptions, "method" | "body">;
type NoBodyOptions = Omit<RequestOptions, "method" | "body">;

export const client = {
  get: <T>(path: string, options?: NoBodyOptions): Promise<T> =>
    request<T>(path, { ...options, method: "GET" }),
  post: <T>(path: string, body?: unknown, options?: BodyOptions): Promise<T> =>
    request<T>(path, { ...options, method: "POST", body }),
  put: <T>(path: string, body?: unknown, options?: BodyOptions): Promise<T> =>
    request<T>(path, { ...options, method: "PUT", body }),
  patch: <T>(path: string, body?: unknown, options?: BodyOptions): Promise<T> =>
    request<T>(path, { ...options, method: "PATCH", body }),
  del: <T>(path: string, options?: NoBodyOptions): Promise<T> =>
    request<T>(path, { ...options, method: "DELETE" }),
};
