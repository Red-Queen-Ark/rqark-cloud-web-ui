import { describe, expect, it } from 'vitest';
import { SYNTAX_THEME_BY_FAMILY, syntaxThemeFor } from './syntaxTheme';
import { THEME_FAMILIES } from '@/stores/themeStore';

describe('syntaxThemeFor', () => {
  it('maps every theme family to a syntax theme', () => {
    for (const family of THEME_FAMILIES) {
      expect(syntaxThemeFor(family.value)).toBeTruthy();
    }
  });

  it('gives each family its own syntax theme', () => {
    const values = Object.values(SYNTAX_THEME_BY_FAMILY);

    expect(new Set(values).size).toBe(values.length);
  });
});
