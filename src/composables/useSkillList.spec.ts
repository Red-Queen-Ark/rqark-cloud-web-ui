import * as skillsApi from '@/api-client/skills';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { resetSkillList, useSkillList } from './useSkillList';

vi.mock('@/api-client/skills', () => ({
  listInstalledSkills: vi.fn(),
}));

describe('useSkillList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetSkillList();
  });

  it('stores the skills the agent cloud answers', async () => {
    (skillsApi.listInstalledSkills as Mock).mockResolvedValue([{ name: 'pdf-forms', description: 'fill PDFs', dir: '/workspace/.rqark/skills/pdf-forms' }]);

    const { skills, load } = useSkillList();
    await load();

    expect(skills.value.map((skill) => skill.name)).toEqual(['pdf-forms']);
  });

  it('asks once and serves the cache afterwards', async () => {
    (skillsApi.listInstalledSkills as Mock).mockResolvedValue([]);

    await useSkillList().load();
    await useSkillList().load();

    expect(skillsApi.listInstalledSkills).toHaveBeenCalledTimes(1);
  });

  it('shares one request between callers that load at the same time', async () => {
    (skillsApi.listInstalledSkills as Mock).mockResolvedValue([]);

    await Promise.all([useSkillList().load(), useSkillList().load()]);

    expect(skillsApi.listInstalledSkills).toHaveBeenCalledTimes(1);
  });

  it('stays empty and silent when the sandbox is not ready', async () => {
    (skillsApi.listInstalledSkills as Mock).mockRejectedValue(new Error('sandbox is still starting'));

    const { skills, load } = useSkillList();
    await expect(load()).resolves.toBeUndefined();

    expect(skills.value).toEqual([]);
  });
});
