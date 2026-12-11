import { agentApiUrl } from '@/config/agentApi';
import { fetchWithAuth } from './fetchWithAuth';

export interface InstalledSkill {
  name: string;
  description: string;
  dir: string;
}

export async function listInstalledSkills(): Promise<InstalledSkill[]> {
  const response = await fetchWithAuth(agentApiUrl('/workspace/skills'));
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }
  return ((await response.json()) as { skills: InstalledSkill[] }).skills ?? [];
}
