import { useAuthStore } from '@/stores/authStore';
import type { ResolvedRequestOptions } from '@/api/client';
import { client } from '@/api/client.gen';
import { getValidRequestBody } from '@/api/core/utils.gen';
import { postAuthRefresh } from '@/api/sdk.gen';
import { readTokenPair, withAuthTokenLock } from '@/utils/authSession';
import { apiBaseUrl, apiFetch } from '@/config/runtime';

const RETRY_EXEMPT_PATHS = ['/auth/'];

export interface ApiRuntimeOptions {
  onSessionExpired?: () => void;
}

export type RefreshOutcome = 'refreshed' | 'invalid' | 'unavailable';

let refreshInFlight: Promise<RefreshOutcome> | null = null;

function isRetryExempt(url: string): boolean {
  return RETRY_EXEMPT_PATHS.some((path) => url.includes(path));
}

async function rotateOrAdopt(): Promise<RefreshOutcome> {
  const auth = useAuthStore();
  const stored = readTokenPair();

  if (stored && stored.refreshToken !== auth.refreshToken) {
    auth.adoptTokens(stored);
    return 'refreshed';
  }

  const refreshToken = auth.refreshToken ?? stored?.refreshToken;
  if (!refreshToken) {
    return 'invalid';
  }

  try {
    const { data, error, response } = await postAuthRefresh({ body: { refresh_token: refreshToken } });
    if (data?.access_token && data.refresh_token) {
      auth.setTokens(data.access_token, data.refresh_token);
      return 'refreshed';
    }
    if (error) {
      const status = response?.status ?? 0;

      return status >= 400 && status < 500 ? 'invalid' : 'unavailable';
    }
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

function refreshTokens(): Promise<RefreshOutcome> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = withAuthTokenLock(rotateOrAdopt).finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

export async function refreshSession(): Promise<boolean> {
  return (await refreshTokens()) === 'refreshed';
}

async function retryWithToken(request: Request, options: ResolvedRequestOptions, token: string): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.set('Authorization', `Bearer ${token}`);

  const body = getValidRequestBody(options);
  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: 'follow',
  };
  if (body !== undefined && body !== null) {
    init.body = body as BodyInit;
  }

  return apiFetch(request.url, init);
}

export function applyApiBaseUrl(): void {
  client.setConfig({ baseUrl: apiBaseUrl(), fetch: apiFetch });
}

export function setupApiClient({ onSessionExpired }: ApiRuntimeOptions = {}): void {
  applyApiBaseUrl();

  client.interceptors.request.use((request) => {
    const auth = useAuthStore();
    if (!auth.accessToken || request.headers.has('Authorization')) {
      return request;
    }

    const headers = new Headers(request.headers);
    headers.set('Authorization', `Bearer ${auth.accessToken}`);
    return new Request(request, { headers });
  });

  client.interceptors.response.use(async (response, request, options) => {
    if (response.status !== 401 || isRetryExempt(request.url)) {
      return response;
    }

    const auth = useAuthStore();
    if (!auth.refreshToken) {
      auth.clearSession();
      onSessionExpired?.();
      return response;
    }

    const outcome = await refreshTokens();
    if (outcome === 'invalid') {
      auth.clearSession();
      onSessionExpired?.();
      return response;
    }
    if (outcome !== 'refreshed') {
      return response;
    }

    return retryWithToken(request, options, auth.accessToken as string);
  });
}
