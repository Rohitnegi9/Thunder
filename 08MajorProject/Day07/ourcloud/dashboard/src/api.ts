// Everything that talks to the Gateway lives here.

export type Role = 'admin' | 'upload' | 'read';
export type VideoStatus = 'UPLOADING' | 'UPLOADED' | 'PROCESSING' | 'READY' | 'FAILED';

export type Session = { token: string; cloudName: string; expiresAt: string };
export type Me = { cloudName: string; email: string };
export type ApiKeyRow = { apiKey: string; role: Role; status: 'active' | 'revoked'; lastUsedAt?: string; createdAt: string };
export type NewKey = { apiKey: string; apiSecret: string; role: Role; warning: string };
export type VideoRow = {
  publicId: string;
  status: VideoStatus;
  size?: number;
  duration?: number;
  qualities: string[];
  error?: string;
  createdAt: string;
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ---------- The login session, saved in the browser ----------
const SESSION_KEY = 'ourcloud.session';

export function loadSession(): Session | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') as Session | null;
    if (session && new Date(session.expiresAt) > new Date()) return session;   // still valid
  } catch {
    /* broken value: treat as logged out */
  }
  return null;
}

export function saveSession(session: Session | null) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

// Called when the Gateway says 401 (token expired, or "logged out everywhere")
let onUnauthorized = () => {};
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

// ---------- One function for every request ----------
export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const session = loadSession();
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (session) headers.Authorization = `Bearer ${session.token}`;

  const res = await fetch(`/api${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    if (res.status === 401 && session) onUnauthorized();   // our session is no longer valid
    throw new ApiError(res.status, data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

// Public playback URLs (no login needed, same as any player on any website)
export const playUrl = (cloud: string, publicId: string, file: string) => `/api/play/${cloud}/${publicId}/${file}`;