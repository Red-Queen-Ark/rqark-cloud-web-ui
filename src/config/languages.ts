export interface LanguageOption {
  value: string;
  label: string;

  short: string;
}

export const LANGUAGES: LanguageOption[] = [
  { value: 'en', label: 'English', short: 'EN' },
  { value: 'zh-tw', label: '繁體中文', short: '繁' },
  { value: 'zh-cn', label: '简体中文', short: '简' },
];

export function languageOption(value?: string): LanguageOption {
  return LANGUAGES.find((option) => option.value === value) ?? LANGUAGES[0];
}
