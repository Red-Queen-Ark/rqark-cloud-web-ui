import { agentApiUrl } from '@/config/agentApi';
import { apiBaseUrl } from '@/config/runtime';
import { useAuthStore } from '@/stores/authStore';
import { fetchWithAuth } from './fetchWithAuth';
import { refreshSession } from './runtime';

export class SkillApiError extends Error {
  public readonly status: number;
  public readonly error: { code: string; message: string };

  public constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'SkillApiError';
    this.status = status;
    this.error = { code, message };
  }
}

/** One skill installed in the caller's volume, as the agent cloud reports it. */
export interface InstalledSkill {
  name: string;
  description: string;
  dir: string;
}

export interface SkillUploadProgress {
  loaded: number;
  total: number;
}

async function toApiError(response: Response): Promise<SkillApiError> {
  let code = `HTTP_${response.status}`;
  let message = response.statusText || `Request failed with status ${response.status}`;
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } };
    code = body.error?.code ?? code;
    message = body.error?.message ?? message;
  } catch {
    return new SkillApiError(response.status, code, message);
  }
  return new SkillApiError(response.status, code, message);
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetchWithAuth(agentApiUrl(path), init);
  if (!response.ok) {
    throw await toApiError(response);
  }
  return response;
}

/** The skills in the caller's volume. The browser cannot read the volume, so this is the only way to see them. */
export async function listInstalledSkills(): Promise<InstalledSkill[]> {
  const response = await request('/workspace/skills');
  return ((await response.json()) as { skills: InstalledSkill[] }).skills ?? [];
}

/** Ask the agent cloud to download a marketplace skill and unpack it into the volume. */
export async function installSkill(name: string): Promise<InstalledSkill> {
  const response = await request('/workspace/skills/install', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
  return (await response.json()) as InstalledSkill;
}

export async function removeInstalledSkill(name: string): Promise<void> {
  await request(`/workspace/skills/${encodeURIComponent(name)}`, { method: 'DELETE' });
}

function xhrUpload(file: File, onProgress?: (progress: SkillUploadProgress) => void): Promise<XMLHttpRequest> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', file, file.name);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${apiBaseUrl()}/skills`);
    const token = useAuthStore().accessToken;
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    xhr.upload.onprogress = (event) => onProgress?.({ loaded: event.loaded, total: event.total });
    xhr.onload = () => resolve(xhr);
    xhr.onerror = () => reject(new SkillApiError(0, 'NETWORK', 'Connection error. Please try again.'));
    xhr.onabort = () => reject(new SkillApiError(0, 'ABORTED', 'Upload cancelled.'));
    xhr.send(form);
  });
}

async function xhrError(xhr: XMLHttpRequest): Promise<SkillApiError> {
  try {
    const body = JSON.parse(xhr.responseText) as { error?: { code?: string; message?: string } };
    return new SkillApiError(xhr.status, body.error?.code ?? `HTTP_${xhr.status}`, body.error?.message ?? xhr.statusText);
  } catch {
    return new SkillApiError(xhr.status, `HTTP_${xhr.status}`, xhr.statusText || 'Upload failed.');
  }
}

/** Upload one skill archive to the marketplace. Admin only; the server answers 403 for anyone else. */
export async function uploadSkillArchive(file: File, onProgress?: (progress: SkillUploadProgress) => void): Promise<void> {
  let xhr = await xhrUpload(file, onProgress);
  if (xhr.status === 401 && (await refreshSession())) {
    xhr = await xhrUpload(file, onProgress);
  }
  if (xhr.status < 200 || xhr.status >= 300) {
    throw await xhrError(xhr);
  }
}
