import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchWithAuth = vi.hoisted(() => vi.fn());
const refreshSession = vi.hoisted(() => vi.fn());
const accessToken = vi.hoisted(() => ({ value: 'token-1' as string | null }));

vi.mock('./fetchWithAuth', () => ({ fetchWithAuth }));
vi.mock('./runtime', () => ({ refreshSession }));
vi.mock('@/config/agentApi', () => ({ agentApiUrl: (path: string) => `/agent-api${path}` }));
vi.mock('@/config/runtime', () => ({ apiBaseUrl: () => '/api' }));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({
    get accessToken() {
      return accessToken.value;
    },
  }),
}));

const { SkillApiError, downloadSkillArchive, installSkill, listInstalledSkills, removeInstalledSkill, uploadSkillArchive } = await import('./skills');

function response(body: unknown, init: ResponseInit = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), init);
}

interface FakeReply {
  status: number;
  body?: unknown;
}

class FakeXhr {
  public status = 200;
  public responseText = '';
  public upload = { onprogress: null as ((event: { loaded: number; total: number }) => void) | null };
  public onload: (() => void) | null = null;
  public onerror: (() => void) | null = null;
  public onabort: (() => void) | null = null;
  public headers: Record<string, string> = {};
  public url = '';
  public method = '';
  public body: FormData | null = null;

  public constructor(reply: FakeReply) {
    this.status = reply.status;
    this.responseText = typeof reply.body === 'string' ? reply.body : reply.body === undefined ? '' : JSON.stringify(reply.body);
  }

  public open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }

  public setRequestHeader(key: string, value: string) {
    this.headers[key] = value;
  }

  public send(body: FormData) {
    this.body = body;
    setTimeout(() => this.onload?.(), 0);
  }
}

function installFakeXhr(replies: FakeReply[]) {
  const sent: FakeXhr[] = [];
  vi.stubGlobal(
    'XMLHttpRequest',
    class extends FakeXhr {
      public constructor() {
        super(replies[sent.length] ?? { status: 200 });
        sent.push(this);
      }
    },
  );
  return sent;
}

function zip(name = 'pdf-forms.zip'): File {
  return new File(['zip'], name, { type: 'application/zip' });
}

describe('skills api client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    accessToken.value = 'token-1';
  });

  it('reads the installed skills from the agent cloud', async () => {
    fetchWithAuth.mockResolvedValue(response({ skills: [{ name: 'pdf-forms', description: 'pdf', dir: '/workspace/.rqark/skills/pdf-forms' }] }));

    const skills = await listInstalledSkills();

    expect(fetchWithAuth.mock.calls[0][0]).toBe('/agent-api/workspace/skills');
    expect(skills).toHaveLength(1);
    expect(skills[0].name).toBe('pdf-forms');
  });

  it('answers an empty list when the body carries none', async () => {
    fetchWithAuth.mockResolvedValue(response({}));

    expect(await listInstalledSkills()).toEqual([]);
  });

  it('installs by name on the agent cloud', async () => {
    fetchWithAuth.mockResolvedValue(response({ name: 'pdf-forms', description: 'pdf', dir: '/workspace/.rqark/skills/pdf-forms' }));

    await installSkill('pdf-forms');

    expect(fetchWithAuth.mock.calls[0][0]).toBe('/agent-api/workspace/skills/install');
    expect(fetchWithAuth.mock.calls[0][1]).toMatchObject({ method: 'POST', body: JSON.stringify({ name: 'pdf-forms' }) });
  });

  it('encodes the name it removes', async () => {
    fetchWithAuth.mockResolvedValue(response(null, { status: 200 }));

    await removeInstalledSkill('a b/c');

    expect(fetchWithAuth.mock.calls[0][0]).toBe('/agent-api/workspace/skills/a%20b%2Fc');
    expect(fetchWithAuth.mock.calls[0][1]).toMatchObject({ method: 'DELETE' });
  });

  it('raises the backend error with its code and message', async () => {
    const body = { error: { code: 'INVALID_SKILL', message: 'skill archive is not a zip' } };
    fetchWithAuth.mockResolvedValueOnce(response(body, { status: 400 })).mockResolvedValueOnce(response(body, { status: 400 }));

    await expect(installSkill('bad')).rejects.toBeInstanceOf(SkillApiError);
    await expect(installSkill('bad')).rejects.toMatchObject({ status: 400, error: { code: 'INVALID_SKILL', message: 'skill archive is not a zip' } });
  });

  it('falls back to the transport status when the body is not json', async () => {
    fetchWithAuth.mockResolvedValue(response('boom', { status: 502, statusText: 'Bad Gateway' }));

    await expect(listInstalledSkills()).rejects.toMatchObject({ status: 502, error: { code: 'HTTP_502', message: 'Bad Gateway' } });
  });

  it('downloads the archive from the data cloud as a blob', async () => {
    fetchWithAuth.mockResolvedValue(response('PK', { headers: { 'Content-Disposition': 'attachment; filename="pdf-forms.zip"' } }));

    const file = await downloadSkillArchive('pdf-forms');

    expect(fetchWithAuth.mock.calls[0][0]).toBe('/api/skills/pdf-forms/download');
    expect(file.filename).toBe('pdf-forms.zip');
    expect(file.blob.size).toBe(2);
  });

  it('encodes the name and falls back to it for the filename', async () => {
    fetchWithAuth.mockResolvedValue(response('PK'));

    const file = await downloadSkillArchive('a b/c');

    expect(fetchWithAuth.mock.calls[0][0]).toBe('/api/skills/a%20b%2Fc/download');
    expect(file.filename).toBe('a b/c.zip');
  });

  it('prefers the utf-8 filename of the download', async () => {
    fetchWithAuth.mockResolvedValue(response('PK', { headers: { 'Content-Disposition': `attachment; filename="fallback.zip"; filename*=UTF-8''%E6%8A%80%E8%83%BD.zip` } }));

    expect((await downloadSkillArchive('skill')).filename).toBe('技能.zip');
  });

  it('raises the backend error when the archive is missing', async () => {
    fetchWithAuth.mockResolvedValue(response({ error: { code: 'NOT_FOUND', message: 'Skill not found.' } }, { status: 404 }));

    await expect(downloadSkillArchive('nope')).rejects.toMatchObject({ status: 404, error: { code: 'NOT_FOUND' } });
  });

  it('uploads the archive to the data cloud with the bearer token', async () => {
    const sent = installFakeXhr([{ status: 201 }]);

    await uploadSkillArchive(zip());

    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe('/api/skills');
    expect(sent[0].method).toBe('POST');
    expect(sent[0].headers.Authorization).toBe('Bearer token-1');
    expect(sent[0].body?.get('file')).toBeInstanceOf(File);
  });

  it('uploads without an authorization header when no token is held', async () => {
    accessToken.value = null;
    const sent = installFakeXhr([{ status: 201 }]);

    await uploadSkillArchive(zip());

    expect(sent[0].headers.Authorization).toBeUndefined();
  });

  it('reports the progress it is given', async () => {
    const sent = installFakeXhr([{ status: 201 }]);
    const progress: number[] = [];

    const upload = uploadSkillArchive(zip(), (event) => progress.push(event.loaded));
    sent[0].upload.onprogress?.({ loaded: 5, total: 10 });
    await upload;

    expect(progress).toEqual([5]);
  });

  it('renews the token once and retries the upload', async () => {
    const sent = installFakeXhr([{ status: 401 }, { status: 201 }]);
    refreshSession.mockResolvedValue(true);

    await uploadSkillArchive(zip());

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(2);
  });

  it('does not retry when the renewal fails', async () => {
    installFakeXhr([{ status: 401, body: { error: { code: 'TOKEN_EXPIRED', message: 'expired' } } }]);
    refreshSession.mockResolvedValue(false);

    await expect(uploadSkillArchive(zip())).rejects.toMatchObject({ status: 401, error: { code: 'TOKEN_EXPIRED' } });
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it('raises the upload error the server wrote', async () => {
    installFakeXhr([{ status: 413, body: { error: { code: 'PAYLOAD_TOO_LARGE', message: 'The archive is larger than the 32 MiB limit.' } } }]);

    await expect(uploadSkillArchive(zip())).rejects.toMatchObject({ status: 413, error: { code: 'PAYLOAD_TOO_LARGE', message: 'The archive is larger than the 32 MiB limit.' } });
  });

  it('falls back to the status when the upload error body is not json', async () => {
    installFakeXhr([{ status: 500, body: 'boom' }]);

    await expect(uploadSkillArchive(zip())).rejects.toMatchObject({ status: 500, error: { code: 'HTTP_500' } });
  });
});
