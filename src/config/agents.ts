export interface AgentParamSpec {
  key: string;

  default?: string;

  multiline?: boolean;

  secret?: boolean;
}

export interface AgentComponentSpec {
  name: string;
  params: AgentParamSpec[];

  nested?: boolean;
}

export const SUB_AGENT_TOOL_NAME = 'SubAgent';

export const AGENT_TOOLS: AgentComponentSpec[] = [
  { name: 'ReadFile', params: [] },
  { name: 'WriteFile', params: [] },
  { name: 'EditFile', params: [] },
  { name: 'ListDir', params: [] },
  { name: 'Grep', params: [] },
  { name: 'ConvertDocument', params: [] },
  { name: 'WebSearch', params: [] },
  { name: 'WebFetch', params: [] },
  { name: 'Exec', params: [] },
  { name: 'PlanUpdate', params: [] },
  { name: 'Skill', params: [] },
  { name: 'MemorySave', params: [] },
  { name: 'MemorySearch', params: [] },
  { name: 'Task', params: [] },
  { name: 'Todo', params: [] },
  { name: SUB_AGENT_TOOL_NAME, params: [], nested: true },
  { name: 'Gitea', params: [{ key: 'token', secret: true }, { key: 'base_url' }, { key: 'username' }] },
  { name: 'GitHub', params: [{ key: 'token', secret: true }, { key: 'base_url' }, { key: 'username' }] },
  { name: 'GitLab', params: [{ key: 'token', secret: true }, { key: 'base_url' }, { key: 'username' }] },
];

export const AGENT_PROMPTS: AgentComponentSpec[] = [
  {
    name: 'RolePrompt',
    params: [
      { key: 'agent_name', default: 'Red Queen Ark' },
      { key: 'user_name', default: 'Sir' },
    ],
  },
  { name: 'AntiSycophancyPrompt', params: [] },
  {
    name: 'CharacterPrompt',
    params: [{ key: 'persona', multiline: true }],
  },
  { name: 'SubAgentPrompt', params: [] },
  { name: 'StatePrompt', params: [] },
  { name: 'MemoryPrompt', params: [] },
  { name: 'PlatformPrompt', params: [] },
  { name: 'WorkspacePrompt', params: [] },
  { name: 'AgentsMdPrompt', params: [] },
  { name: 'SkillsPrompt', params: [] },
  { name: 'DateTimePrompt', params: [{ key: 'timezone_name', default: 'Asia/Hong_Kong' }] },
  { name: 'GitProjectPrompt', params: [] },
];

export type AgentComponentKind = 'tools' | 'prompts';

export interface AgentComponentRef {
  name: string;

  params?: Record<string, unknown>;
}

export function agentCatalogue(kind: AgentComponentKind): AgentComponentSpec[] {
  return kind === 'tools' ? AGENT_TOOLS : AGENT_PROMPTS;
}

export function findAgentComponent(kind: AgentComponentKind, name: string): AgentComponentSpec | undefined {
  return agentCatalogue(kind).find((spec) => spec.name === name);
}

export function createAgentComponentRef(spec: AgentComponentSpec): AgentComponentRef {
  const params: Record<string, unknown> = {};

  for (const param of spec.params) {
    if (param.default !== undefined) {
      params[param.key] = param.default;
    }
  }

  if (spec.nested) {
    params.prompts = [];
    params.tools = [];
  }

  return Object.keys(params).length > 0 ? { name: spec.name, params } : { name: spec.name };
}

function isComponentRef(value: unknown): value is AgentComponentRef {
  return typeof value === 'object' && value !== null && typeof (value as AgentComponentRef).name === 'string';
}

export function cleanAgentComponentRef(ref: AgentComponentRef): AgentComponentRef {
  const params: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(ref.params ?? {})) {
    if (value === '' || value === undefined || value === null) {
      continue;
    }
    params[key] = Array.isArray(value) ? value.filter(isComponentRef).map(cleanAgentComponentRef) : value;
  }

  return Object.keys(params).length > 0 ? { name: ref.name, params } : { name: ref.name };
}

export function cleanAgentComponents(refs: AgentComponentRef[]): AgentComponentRef[] {
  return refs.map(cleanAgentComponentRef);
}

export function migrateAgentComponentRef(ref: AgentComponentRef): AgentComponentRef {
  if (ref.name !== 'CharacterPrompt' || ref.params?.persona !== undefined) {
    return ref;
  }

  const legacy = [ref.params?.identity, ref.params?.personality].filter((value): value is string => typeof value === 'string' && value !== '');

  if (legacy.length === 0) {
    return ref;
  }

  return { name: ref.name, params: { persona: legacy.join('\n\n') } };
}

export function toAgentComponentRefs(entries: { name?: string; params?: Record<string, unknown> }[] | undefined): AgentComponentRef[] {
  return (entries ?? []).filter((entry): entry is AgentComponentRef => typeof entry.name === 'string' && entry.name !== '').map(migrateAgentComponentRef);
}

export function agentHasSubAgent(tools: { name?: string }[] | undefined): boolean {
  return (tools ?? []).some((tool) => tool.name === SUB_AGENT_TOOL_NAME);
}
