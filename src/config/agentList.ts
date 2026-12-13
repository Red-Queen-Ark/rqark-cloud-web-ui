import type { RepositoryAgentName } from '@/api';

export interface AgentEntry {
  id?: string;
  name: string;
}

export function toAgentEntries(entries: readonly (string | RepositoryAgentName)[]): AgentEntry[] {
  const result: AgentEntry[] = [];

  for (const entry of entries) {
    if (typeof entry === 'string') {
      if (entry !== '') {
        result.push({ name: entry });
      }
      continue;
    }
    if (entry && typeof entry.name === 'string' && entry.name !== '') {
      result.push(entry.id === undefined ? { name: entry.name } : { id: entry.id, name: entry.name });
    }
  }

  return result;
}
