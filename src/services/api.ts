// Relative '/api' works seamlessly in AI Studio preview and reverse-proxied deployments.
// When deploying the frontend separately (e.g. Vercel -> Render), set VITE_API_BASE_URL.
function resolveApiBaseUrl(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (!raw) return '/api';
  const trimmed = raw.replace(/\/+$/, '');
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
}

export const API_BASE_URL = resolveApiBaseUrl();

// Token is held strictly in JS memory (never localStorage/sessionStorage).
let authToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const targetUrl = `${API_BASE_URL}${path}`;
  let response: Response;
  try {
    response = await fetch(targetUrl, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      `Unable to reach the GymGuard backend (${targetUrl}). Verify the server is running and CORS allows this origin.`,
      0
    );
  }

  let data: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    let msg: string;
    if (
      data &&
      typeof data === 'object' &&
      'error' in data &&
      typeof (data as { error: unknown }).error === 'string'
    ) {
      msg = (data as { error: string }).error;
    } else if (response.status === 404) {
      msg = `API endpoint not found at ${targetUrl} (404). Check that VITE_API_BASE_URL points to your live backend (e.g. https://<your-render-service>.onrender.com/api) and redeploy the frontend.`;
    } else {
      msg = `Request failed with status ${response.status}.`;
    }
    if (response.status === 401 && path !== '/auth/login' && path !== '/auth/register' && path !== '/auth/setup-admin') {
      onUnauthorizedHandler?.();
    }
    throw new ApiError(msg, response.status);
  }

  return data as T;
}
