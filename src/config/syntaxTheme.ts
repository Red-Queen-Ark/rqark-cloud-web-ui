export const SYNTAX_THEME_BY_FAMILY = {
  base: 'github',
  gqs: 'tokyo-night',
  redqueen: 'dracula',
  eva: 'gruvbox',
  matrix: 'matrix',
} as const;

export type SyntaxThemeFamily = keyof typeof SYNTAX_THEME_BY_FAMILY;

export const SYNTAX_THEMES = Object.values(SYNTAX_THEME_BY_FAMILY);

export function syntaxThemeFor(family: SyntaxThemeFamily): string {
  return SYNTAX_THEME_BY_FAMILY[family];
}
