import type { AgentEntry } from '@/config/agentList';

export function agentNameById(agents: AgentEntry[], id: string | undefined): string {
  if (!id) {
    return '';
  }
  const name = agents.find((agent) => agent.id === id)?.name;
  return typeof name === 'string' ? name : '';
}
