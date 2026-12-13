export interface ServerConfig {
  apiBaseUrl: string;
  agentApiBaseUrl: string;
}

const API_BASE_PATH = stripTrailingSlash(import.meta.env.VITE_API_BASE_URL || '/api');

const AGENT_API_BASE_PATH = stripTrailingSlash(import.meta.env.VITE_AGENT_API_BASE_URL || '/agent-api');

const LOCAL_API_BASE_URL = 'http://localhost:7302/api';
const LOCAL_AGENT_API_BASE_URL = 'http://localhost:8000/api';

let servers: ServerConfig = {
  apiBaseUrl: LOCAL_API_BASE_URL,
  agentApiBaseUrl: LOCAL_AGENT_API_BASE_URL,
};

declare const __DESKTOP_BUILD__: boolean;

export function isDesktop(): boolean {
  if (typeof __DESKTOP_BUILD__ !== 'undefined' && __DESKTOP_BUILD__) {
    return true;
  }
  return typeof window !== 'undefined' && '_wails' in window;
}

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function isAbsolute(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

export async function initRuntimeConfig(): Promise<void> {
  if (!isDesktop()) {
    return;
  }
  const { loadServerConfig } = await import('@/config/desktopSettings');
  const stored = await loadServerConfig();
  servers = {
    apiBaseUrl: stripTrailingSlash(stored.apiBaseUrl) || LOCAL_API_BASE_URL,
    agentApiBaseUrl: stripTrailingSlash(stored.agentApiBaseUrl) || LOCAL_AGENT_API_BASE_URL,
  };
}

export async function saveServerConfig(next: ServerConfig): Promise<void> {
  servers = {
    apiBaseUrl: stripTrailingSlash(next.apiBaseUrl),
    agentApiBaseUrl: stripTrailingSlash(next.agentApiBaseUrl),
  };
  if (!isDesktop()) {
    return;
  }
  const { saveServerConfig: persist } = await import('@/config/desktopSettings');
  await persist(servers);
}

export function apiBaseUrl(): string {
  return API_BASE_PATH;
}

export function agentApiBaseUrl(): string {
  return AGENT_API_BASE_PATH;
}

export function serverConfig(): ServerConfig {
  return { ...servers };
}

export function agentWsUrl(path: string): string {
  const base = isDesktop() && servers.agentApiBaseUrl ? servers.agentApiBaseUrl : AGENT_API_BASE_PATH;
  const url = isAbsolute(base) ? new URL(`${base}${path}`) : new URL(`${base}${path}`, window.location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

export async function apiFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  return fetch(input as RequestInfo, init);
}

export async function voiceWorkletUrl(path: string): Promise<string> {
  const url = new URL(`${import.meta.env.BASE_URL}${path}`, window.location.origin).toString();
  if (!isDesktop()) {
    return url;
  }
  const response = await fetch(url);
  const source = await response.text();
  return URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
}
