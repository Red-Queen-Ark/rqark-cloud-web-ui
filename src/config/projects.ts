import type { ApiProjectDto } from '@/api';

export function projectLabel(project?: Pick<ApiProjectDto, 'project_name'> | null): string {
  return project?.project_name ?? '';
}

export function projectPathLabel(path?: string | null): string {
  const trimmed = (path ?? '').trim();
  return trimmed ? `/workspace/${trimmed}` : '/workspace';
}

export interface ProjectPathCheck {
  ok: boolean;

  path: string;

  error?: string;
}

export function checkProjectPath(raw: string): ProjectPathCheck {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, path: '', error: 'pathRequired' };
  }
  if (trimmed.startsWith('/')) {
    return { ok: false, path: trimmed, error: 'pathNoLeadingSlash' };
  }
  if (trimmed.includes('\\')) {
    return { ok: false, path: trimmed, error: 'pathNoBackslash' };
  }
  if (trimmed.split('/').includes('..')) {
    return { ok: false, path: trimmed, error: 'pathNoParent' };
  }

  const normalized = trimmed
    .split('/')
    .filter((segment) => segment !== '' && segment !== '.')
    .join('/');
  if (!normalized) {
    return { ok: false, path: '', error: 'pathRequired' };
  }
  return { ok: true, path: normalized };
}

export function checkProjectName(raw: string): { ok: boolean; name: string; error?: string } {
  const name = raw.trim();
  if (!name) {
    return { ok: false, name, error: 'nameRequired' };
  }
  if (/[\u0000-\u001f\u007f]/.test(name)) {
    return { ok: false, name, error: 'nameInvalid' };
  }
  if ([...name].length > 64) {
    return { ok: false, name, error: 'nameTooLong' };
  }
  return { ok: true, name };
}

export function basename(path: string): string {
  const segments = path.split('/').filter(Boolean);
  return segments.at(-1) ?? '';
}
