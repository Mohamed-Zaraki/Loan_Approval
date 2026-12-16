import { ApiError } from './errors';

export const API_BASE_URL = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/$/, '');

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  /** JSON request body. Ignored when `rawBody` is provided. */
  body?: unknown;
  /** Raw request body (for example FormData for multipart uploads). */
  rawBody?: BodyInit;
}

function errorMessage(payload: unknown, status: number): string {
  let message = `Request failed with status ${status}.`;
  if (payload && typeof payload === 'object') {
    const detail = (payload as { detail?: unknown; message?: unknown }).detail;
    const fallback = (payload as { message?: unknown }).message;
    if (typeof detail === 'string') {
      message = detail;
    } else if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: unknown } | null;
      if (first && typeof first.msg === 'string') message = first.msg;
    } else if (typeof fallback === 'string') {
      message = fallback;
    }
  }
  return message;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { body, rawBody, headers, ...init } = options;
  const finalHeaders = new Headers(headers);
  let payload = rawBody;
  if (body !== undefined) {
    finalHeaders.set('Content-Type', 'application/json');
    payload = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      method: init.method ?? (body !== undefined || rawBody !== undefined ? 'POST' : 'GET'),
      body: payload,
      credentials: 'include',
      headers: finalHeaders,
    });
  } catch {
    throw new ApiError(
      'Could not reach the LoanFlow API. Check your connection and try again.',
      0,
    );
  }

  if (!response.ok) {
    let parsed: unknown = null;
    try {
      parsed = await response.json();
    } catch {
      // Keep the status-based message when the body is not JSON.
    }
    throw new ApiError(errorMessage(parsed, response.status), response.status);
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError('The server returned an unreadable response.', response.status);
  }
}
