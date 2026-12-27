import { auth } from './firebase';

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function apiGet<T>(path: string, requireAuth = false): Promise<T> {
  const headers = requireAuth
    ? { ...(await authHeaders()), Accept: 'application/json' }
    : { Accept: 'application/json' };
  const res = await fetch(path, { headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((body as { error?: string }).error || `Request failed (${res.status}).`);
  }
  return body as T;
}

export async function apiPost<T>(path: string, payload: unknown, requireAuth = false): Promise<T> {
  const headers = requireAuth ? await authHeaders() : { 'Content-Type': 'application/json' };
  const res = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((body as { error?: string }).error || `Request failed (${res.status}).`);
  }
  return body as T;
}
