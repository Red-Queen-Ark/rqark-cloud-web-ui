import type { InstalledSkill } from '@/api-client/skills';
import { listInstalledSkills } from '@/api-client/skills';
import { ref } from 'vue';

/**
 * The skills in the caller's volume, read once per page load. They are read from
 * the agent cloud rather than the data cloud: the volume is not reachable from
 * the browser, so the agent cloud is the only surface that knows what is
 * installed. A single read is enough for the slash panel, and the cache is
 * module wide so a second chat page does not ask again.
 */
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
      // A sandbox that is switched off or still starting answers no skills, and
      // that is not worth an alert: the panel simply offers the other entries.
    } finally {
      inFlight = null;
    }
  })();

  await inFlight;
}

/** For tests: forget the cached list, as a fresh page load would. */
export function resetSkillList(): void {
  skills.value = [];
  loaded = false;
  inFlight = null;
}

export function useSkillList() {
  return { skills, load };
}
