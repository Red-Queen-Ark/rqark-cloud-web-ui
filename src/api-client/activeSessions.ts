import { agentApiUrl } from '@/config/agentApi';
import { fetchWithAuth } from './fetchWithAuth';

export async function fetchActiveSessions(): Promise<string[] | null> {
  try {
    const response = await fetchWithAuth(agentApiUrl('/chat/sessions/active'));
    if (!response.ok) {
      return null;
    }
    const body = (await response.json()) as { active?: unknown };
    const active = body.active;
    if (!Array.isArray(active)) {
      return null;
    }
    return active.filter((id): id is string => typeof id === 'string' && id !== '');
  } catch {
    return null;
  }
}
