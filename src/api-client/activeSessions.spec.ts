import { fetchWithAuth } from '@/api-client/fetchWithAuth';
import { fetchActiveSessions } from './activeSessions';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/api-client/fetchWithAuth', () => ({ fetchWithAuth: vi.fn() }));

function ok(body: unknown): Response {
  return {
    ok: true,
    json: async () => body,
  } as Response;
}

describe('fetchActiveSessions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads the running sessions', async () => {
    (fetchWithAuth as ReturnType<typeof vi.fn>).mockResolvedValue(ok({ active: ['s1', 's2'] }));

    expect(await fetchActiveSessions()).toEqual(['s1', 's2']);
  });

  it('reports an empty list when nothing is running', async () => {
    (fetchWithAuth as ReturnType<typeof vi.fn>).mockResolvedValue(ok({ active: [] }));

    expect(await fetchActiveSessions()).toEqual([]);
  });

  it('leaves out anything that is not a session id', async () => {
    (fetchWithAuth as ReturnType<typeof vi.fn>).mockResolvedValue(ok({ active: ['s1', 42, '', null] }));

    expect(await fetchActiveSessions()).toEqual(['s1']);
  });

  it('reports an unknown answer as unknown rather than as quiet', async () => {
    (fetchWithAuth as ReturnType<typeof vi.fn>).mockResolvedValue(ok({}));

    expect(await fetchActiveSessions()).toBeNull();
  });

  it('reports a rejected request as unknown rather than as quiet', async () => {
    (fetchWithAuth as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: false } as Response);

    expect(await fetchActiveSessions()).toBeNull();
  });

  it('reports an unreachable cloud as unknown rather than as quiet', async () => {
    (fetchWithAuth as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('offline'));

    expect(await fetchActiveSessions()).toBeNull();
  });
});
