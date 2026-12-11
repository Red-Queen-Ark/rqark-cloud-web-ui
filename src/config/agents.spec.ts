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
    // `SubAgentPrompt` only tells the model how to behave as a subagent; it is
    // `SubAgent` that lets an agent spawn one, and only that is the marker.
    expect(agentHasSubAgent([{ name: 'SubAgentPrompt' }])).toBe(false);
  });
});

describe('agent skill catalogue', () => {
  it('offers the skill tool and the skills prompt', () => {
    expect(AGENT_TOOLS.map((spec) => spec.name)).toContain('Skill');
    expect(AGENT_PROMPTS.map((spec) => spec.name)).toContain('SkillsPrompt');
  });

  it('places the skills prompt between the workspace prompts and the clock', () => {
    // rqark-app gives `SkillsPrompt` priority 55: after `AgentsMdPrompt` (50)
    // and before `DateTimePrompt` (60), so the list sits with the rest of the
    // workspace context rather than beside the character.
    const names = AGENT_PROMPTS.map((spec) => spec.name);
    expect(names.indexOf('SkillsPrompt')).toBeGreaterThan(names.indexOf('AgentsMdPrompt'));
    expect(names.indexOf('SkillsPrompt')).toBeLessThan(names.indexOf('DateTimePrompt'));
  });
});
