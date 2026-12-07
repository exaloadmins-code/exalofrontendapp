/**
 * Minimal fetch helper for Exalo backend APIs.
 * Preserves structured JSON error bodies (e.g. Train/Focus insufficient-pool 422).
 *
 * Protected requests attach Authorization: Bearer <current access token> at
 * send time. A stale caller-supplied Authorization header is ignored.
 * Idempotent requests may be retried once after a refresh. Mutations are not
 * replayed. Headers are never logged.
 */

import { getApiBaseUrl } from '@/config/env';
import { getAuthTransport } from '@/services/api/authTransport';

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  readonly code: string | null;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
    this.code = readErrorCode(body);
  }
}

function readErrorCode(body: unknown): string | null {
  if (!body || typeof body !== 'object') {
    return null;
  }
  const code = (body as Record<string, unknown>).code;
  return typeof code === 'string' && code.trim() ? code : null;
}

export type EmptyPoolErrorBody = {
  detail: string;
  available_question_count: number;
  page_size?: number;
};

/** Focus start 422 when requested count exceeds unique eligible pool. */
export type FocusInsufficientPoolErrorBody = {
  detail: string;
  requested_question_count: number;
  available_question_count: number;
};

/** @deprecated Use EmptyPoolErrorBody / isEmptyPoolError */
export type InsufficientPoolErrorBody = EmptyPoolErrorBody & {
  requested_question_count?: number;
};

export function isEmptyPoolError(
  err: unknown,
): err is ApiError & { body: EmptyPoolErrorBody } {
  if (!(err instanceof ApiError) || err.status !== 422) {
    return false;
  }
  const body = err.body;
  if (!body || typeof body !== 'object') {
    return false;
  }
  const record = body as Record<string, unknown>;
  return typeof record.available_question_count === 'number';
}

export function isFocusInsufficientPoolError(
  err: unknown,
): err is ApiError & { body: FocusInsufficientPoolErrorBody } {
  if (!(err instanceof ApiError) || err.status !== 422) {
    return false;
  }
  const body = err.body;
  if (!body || typeof body !== 'object') {
    return false;
  }
  const record = body as Record<string, unknown>;
  return (
    typeof record.available_question_count === 'number' &&
    typeof record.requested_question_count === 'number'
  );
}

/** @deprecated Use isEmptyPoolError */
export const isInsufficientPoolError = isEmptyPoolError;

export function formatEmptyPoolMessage(body: EmptyPoolErrorBody): string {
  const available = body.available_question_count;
  if (available <= 0) {
    return 'No questions are available for this topic and difficulty yet. Try another topic or difficulty.';
  }
  return `Only ${available} question${available === 1 ? '' : 's'} available for this topic and difficulty.`;
}

export function formatFocusInsufficientPoolMessage(
  body: FocusInsufficientPoolErrorBody,
): string {
  const available = body.available_question_count;
  const requested = body.requested_question_count;
  if (available <= 0) {
    return 'No unique questions are available for this Focus selection yet. Choose different topics or another difficulty.';
  }
  return `Only ${available} unique question${available === 1 ? '' : 's'} ${available === 1 ? 'is' : 'are'} available for this selection (you asked for ${requested}). Choose fewer questions, different topics, or another difficulty.`;
}

/** @deprecated Use formatEmptyPoolMessage */
export function formatInsufficientPoolMessage(body: EmptyPoolErrorBody): string {
  return formatEmptyPoolMessage(body);
}

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function isIdempotent(method: string | undefined): boolean {
  const normalized = (method ?? 'GET').toUpperCase();
  return normalized === 'GET' || normalized === 'HEAD' || normalized === 'OPTIONS';
}

function headersWithoutAuthorization(headers: HeadersInit | undefined): Record<string, string> {
  if (!headers) {
    return {};
  }
  const resolved = new Headers(headers);
  const result: Record<string, string> = {};
  resolved.forEach((value, key) => {
    if (key.toLowerCase() !== 'authorization') {
      result[key] = value;
    }
  });
  return result;
}

function detailFrom(body: unknown, status: number): string {
  if (
    body &&
    typeof body === 'object' &&
    'detail' in body &&
    typeof (body as { detail: unknown }).detail === 'string'
  ) {
    return (body as { detail: string }).detail;
  }
  return `Request failed with status ${status}`;
}

async function request<T>(
  path: string,
  init: RequestInit | undefined,
  authAttempted: boolean,
  tokenOverride?: string,
): Promise<T> {
  const base = getApiBaseUrl();
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`;
  const transport = getAuthTransport();
  const token = tokenOverride ?? (await transport.getAccessToken());
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    ...headersWithoutAuthorization(init?.headers),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network request failed';
    throw new ApiError(
      `Cannot reach the API at ${base}. Check EXPO_PUBLIC_API_URL and that the backend is running. (${message})`,
      0,
      null,
    );
  }

  if (response.status === 401 && !authAttempted) {
    const refreshed = await transport.refreshAccessToken();
    if (refreshed && isIdempotent(init?.method)) {
      return request<T>(path, init, true, refreshed);
    }
    if (!refreshed) {
      transport.onSessionInvalid?.();
    }
  } else if (response.status === 401 && authAttempted) {
    transport.onSessionInvalid?.();
  }

  const body = await parseBody(response);
  if (!response.ok) {
    throw new ApiError(detailFrom(body, response.status), response.status, body);
  }
  return body as T;
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  return request<T>(path, init, false);
}
