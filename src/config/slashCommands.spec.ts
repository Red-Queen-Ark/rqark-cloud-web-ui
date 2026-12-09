import type { ApiSopDto } from '@/api';
import { describe, expect, it } from 'vitest';
import { SLASH_COMMANDS, slashEntries, slashSource } from './slashCommands';

const translate = (key: string) => key;

const sops: ApiSopDto[] = [
  { slug: 'trip-itinerary', title: 'Trip itinerary', content: '# Trip itinerary' },
  { slug: 'weekly-review', title: 'Weekly review', content: '# Weekly review' },
];

describe('slashEntries', () => {
  it('offers every built-in command for a bare slash', () => {
    const entries = slashEntries('/', [], translate);

    expect(entries.map((entry) => entry.name)).toEqual(SLASH_COMMANDS.map((command) => command.name));
    expect(entries.every((entry) => entry.kind === 'builtin')).toBe(true);
  });

  it('narrows both lists with startsWith', () => {
    expect(slashEntries('/t', sops, translate).map((entry) => entry.name)).toEqual(['/trip-itinerary']);
    expect(slashEntries('/s', sops, translate).map((entry) => entry.name)).toEqual(['/stop']);
    expect(slashEntries('/zzz', sops, translate)).toEqual([]);
  });

  it('lists a SOP after the built-in commands with its title', () => {
    const entries = slashEntries('/', sops, translate);

    expect(entries.slice(SLASH_COMMANDS.length)).toEqual([
      { name: '/trip-itinerary', label: 'Trip itinerary', kind: 'sop' },
      { name: '/weekly-review', label: 'Weekly review', kind: 'sop' },
    ]);
  });

  it('lets a built-in win a name clash', () => {
    const entries = slashEntries('/stop', [{ slug: 'stop', title: 'Stop it' }], translate);

    expect(entries).toHaveLength(1);
    expect(entries[0].kind).toBe('builtin');
  });

  it('drops a SOP without a slug', () => {
    expect(slashEntries('/', [{ title: 'No slug' }], translate)).toHaveLength(SLASH_COMMANDS.length);
  });

  it('matches case-sensitively', () => {
    expect(slashEntries('/S', sops, translate)).toEqual([]);
  });

  it('lists skills between the built-in commands and the SOPs', () => {
    const entries = slashEntries('/', sops, translate, [{ name: 'pdf-forms', description: 'fill and flatten AcroForm PDFs', dir: '/s/pdf-forms' }]);

    expect(entries.map((entry) => entry.name)).toEqual([...SLASH_COMMANDS.map((command) => command.name), '/pdf-forms', '/trip-itinerary', '/weekly-review']);
    expect(entries.find((entry) => entry.name === '/pdf-forms')).toEqual({ name: '/pdf-forms', label: 'fill and flatten AcroForm PDFs', kind: 'skill' });
  });

  it('lets a skill win a name clash with a SOP', () => {
    const entries = slashEntries('/trip', [{ slug: 'trip', title: 'SOP trip' }], translate, [{ name: 'trip', description: 'Skill trip', dir: '/s/trip' }]);

    expect(entries).toHaveLength(1);
    expect(entries[0].kind).toBe('skill');
    expect(entries[0].label).toBe('Skill trip');
  });

  it('lets a built-in win a name clash with a skill', () => {
    const entries = slashEntries('/stop', [], translate, [{ name: 'stop', description: 'Skill stop', dir: '/s/stop' }]);

    expect(entries).toHaveLength(1);
    expect(entries[0].kind).toBe('builtin');
  });

  it('drops a skill without a name', () => {
    expect(slashEntries('/', [], translate, [{ name: '', description: 'x', dir: '/s' }])).toHaveLength(SLASH_COMMANDS.length);
  });

  it('shows the source column only for a loaded entry', () => {
    expect(slashSource({ name: '/clear', label: 'Clear', kind: 'builtin' })).toBe('');
    expect(slashSource({ name: '/trip', label: 'Trip', kind: 'sop' })).toBe('sop');
    expect(slashSource({ name: '/pdf-forms', label: 'PDF', kind: 'skill' })).toBe('skill');
  });
});
