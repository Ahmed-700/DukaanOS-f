import type { ApiErrorBody } from '../types/api';
import { accessToken } from './supabaseClient';

const BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: any,
  ) {
    super(message);
  }
  get isNetwork() {
    return this.status === 0;
  }
}

/** In-memory only: an elevation token never touches storage and dies with the tab. */
let elevation: { token: string; expiresAt: number } | null = null;
export function setElevation(token: string | null, expiresAt?: string) {
  elevation = token ? { token, expiresAt: expiresAt ? Date.parse(expiresAt) : Date.now() + 4 * 60_000 } : null;
}
export function currentElevation() {
  if (elevation && elevation.expiresAt > Date.now() + 5_000) return elevation.token;
  elevation = null;
  return null;
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  form?: FormData;
  auth?: boolean;
  signal?: AbortSignal;
  /** Return the raw Response (e.g. CSV download). */
  raw?: boolean;
}

export async function api<T = any>(path: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.auth !== false) {
    const token = await accessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const elev = currentElevation();
  if (elev && opts.auth !== false) headers['X-Elevation-Token'] = elev;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method: opts.method ?? (body ? 'POST' : 'GET'),
      headers,
      body,
      signal: opts.signal,
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK', "You're offline or the server can't be reached");
  }
  if (opts.raw && res.ok) return res as unknown as T;
  const text = await res.text();
  const data = text ? safeJson(text) : null;
  if (!res.ok) {
    const e = (data as ApiErrorBody | null)?.error;
    throw new ApiError(res.status, e?.code ?? 'HTTP_' + res.status, e?.message ?? 'Request failed', e?.details);
  }
  return data as T;
}

function safeJson(t: string) {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

export const isPinError = (e: unknown) => e instanceof ApiError && (e.code === 'PIN_REQUIRED' || e.code === 'PIN_SETUP_REQUIRED');
