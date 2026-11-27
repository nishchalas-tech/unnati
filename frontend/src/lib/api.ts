const TOKEN_KEY = 'unnati.token';
const MEMBER_KEY = 'unnati.member';

export type Member = {
  id: number;
  name: string;
  name_kn?: string;
  role: 'leader' | 'member' | 'facilitator';
  phone?: string;
  accent?: string;
  capacity_per_day?: number;
  availability?: string;
  group?: any;
};

export class ApiError extends Error {
  status: number;
  detail: any;
  constructor(status: number, detail: any) {
    super(typeof detail === 'string' ? detail : detail?.detail || 'Request failed');
    this.status = status;
    this.detail = detail;
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredMember(): Member | null {
  const raw = localStorage.getItem(MEMBER_KEY);
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function storeSession(token: string, member: Member) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(MEMBER_KEY, JSON.stringify(member));
  // Third fallback carrier: some proxies strip custom headers on the way through.
  try {
    document.cookie = `unnati_token=${encodeURIComponent(token)}; Path=/; Max-Age=${60 * 60 * 24}; SameSite=None; Secure`;
  } catch {
    /* cookie blocked — the header carriers still cover it */
  }
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(MEMBER_KEY);
  try {
    document.cookie = 'unnati_token=; Path=/; Max-Age=0; SameSite=None; Secure';
  } catch {
    /* ignore */
  }
}

type Options = {
  method?: string;
  body?: any;
  signal?: AbortSignal;
};

function withQueryToken(path: string, token: string) {
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}t=${encodeURIComponent(token)}`;
}

export async function api<T = any>(path: string, opts: Options = {}): Promise<T> {
  const token = getToken();
  const send = async (target: string) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    // Carry the session on every channel a proxy might leave intact.
    if (token) {
      headers.Authorization = `Bearer ${token}`;
      headers['X-Unnati-Token'] = token;
    }
    return fetch(`/api${target}`, {
      method: opts.method || 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: opts.signal,
      credentials: 'same-origin',
    });
  };
  let res: Response;
  try {
    res = await send(path);
    // If the token never reached the server, retry once with it in the URL.
    if (res.status === 401 && token && !/[?&]t=/.test(path)) {
      res = await send(withQueryToken(path, token));
    }
  } catch (err: any) {
    throw new ApiError(0, 'Network unavailable. Your change is kept locally if it was a progress update.');
  }
  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    if (res.status === 401) {
      clearSession();
      // let the auth provider drop the in-memory session so routes bounce to /login
      window.dispatchEvent(new Event('unnati:unauthorized'));
    }
    throw new ApiError(res.status, data);
  }
  return data as T;
}

export const get = <T = any>(p: string) => api<T>(p);
export const post = <T = any>(p: string, body?: any) => api<T>(p, { method: 'POST', body });
export const patch = <T = any>(p: string, body?: any) => api<T>(p, { method: 'PATCH', body });
export const put = <T = any>(p: string, body?: any) => api<T>(p, { method: 'PUT', body });
