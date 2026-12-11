import type { InstalledSkill } from '@/api-client/skills';
import { listInstalledSkills } from '@/api-client/skills';
import { ref } from 'vue';

const skills = ref<InstalledSkill[]>([]);
let loaded = false;
let inFlight: Promise<void> | null = null;

async function load(): Promise<void> {
  if (loaded || inFlight) {
    await inFlight;
    return;
  }

  inFlight = (async () => {
    try {
      skills.value = await listInstalledSkills();
      loaded = true;
    } catch {
    } finally {
      inFlight = null;
    }
  })();

  await inFlight;
}

export function resetSkillList(): void {
  skills.value = [];
  loaded = false;
  inFlight = null;
}

export function useSkillList() {
  return { skills, load };
}
