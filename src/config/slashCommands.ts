import type { ApiSopDto } from '@/api';
import type { InstalledSkill } from '@/api-client/skills';

export interface SlashEntry {
  name: string;
  label: string;
  kind: 'builtin' | 'sop' | 'skill';
}

/**
 * The commands the front end answers itself. They are the two that act on the
 * turn rather than sending text: stopping it, and compacting the conversation
 * behind the next one. A SOP of the same name never shadows them.
 */
export const SLASH_COMMANDS: { name: string; descriptionKey: string }[] = [
  { name: '/compact', descriptionKey: 'chat.slashCompact' },
  { name: '/stop', descriptionKey: 'chat.slashStop' },
];

export function slashEntries(prefix: string, sops: ApiSopDto[], translate: (key: string) => string, skills: InstalledSkill[] = []): SlashEntry[] {
  const builtin = SLASH_COMMANDS.filter((command) => command.name.startsWith(prefix)).map((command) => ({ name: command.name, label: translate(command.descriptionKey), kind: 'builtin' as const }));
  const taken = new Set(SLASH_COMMANDS.map((command) => command.name));
  const skillEntries = skills
    .map((skill) => ({ name: `/${skill.name ?? ''}`, label: skill.description ?? '' }))
    .filter((entry) => entry.name.length > 1 && !taken.has(entry.name) && entry.name.startsWith(prefix))
    .map((entry) => {
      taken.add(entry.name);
      return { ...entry, kind: 'skill' as const };
    });
  const sopEntries = sops
    .map((sop) => ({ name: `/${sop.slug ?? ''}`, label: sop.title ?? '' }))
    .filter((entry) => entry.name.length > 1 && !taken.has(entry.name) && entry.name.startsWith(prefix))
    .map((entry) => ({ ...entry, kind: 'sop' as const }));
  return [...builtin, ...skillEntries, ...sopEntries];
}

export function slashSource(entry: SlashEntry): string {
  return entry.kind === 'builtin' ? '' : entry.kind;
}
