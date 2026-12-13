import { describe, expect, it } from 'vitest';
import { AGENT_PROMPTS, AGENT_TOOLS, SUB_AGENT_TOOL_NAME, agentHasSubAgent } from './agents';

describe('agent subagent detection', () => {
  it('is true only when the tools carry the subagent tool', () => {
    expect(agentHasSubAgent([{ name: 'ReadFile' }, { name: SUB_AGENT_TOOL_NAME }])).toBe(true);
    expect(agentHasSubAgent([{ name: 'ReadFile' }])).toBe(false);
    expect(agentHasSubAgent([])).toBe(false);
    expect(agentHasSubAgent(undefined)).toBe(false);
  });

  it('does not mistake the subagent prompt for the subagent tool', () => {
    expect(agentHasSubAgent([{ name: 'SubAgentPrompt' }])).toBe(false);
  });
});

describe('agent skill catalogue', () => {
  it('offers the skill tool and the skills prompt', () => {
    expect(AGENT_TOOLS.map((spec) => spec.name)).toContain('Skill');
    expect(AGENT_PROMPTS.map((spec) => spec.name)).toContain('SkillsPrompt');
  });

  it('places the skills prompt between the workspace prompts and the clock', () => {
    const names = AGENT_PROMPTS.map((spec) => spec.name);
    expect(names.indexOf('SkillsPrompt')).toBeGreaterThan(names.indexOf('AgentsMdPrompt'));
    expect(names.indexOf('SkillsPrompt')).toBeLessThan(names.indexOf('DateTimePrompt'));
  });
});
