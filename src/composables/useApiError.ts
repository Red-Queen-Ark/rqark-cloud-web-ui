import { i18n } from '@/i18n';
import { apiErrorCode, apiErrorMessage } from '@/api-client/error';

const TRANSLATED_CODES = ['UNAUTHORIZED', 'FORBIDDEN', 'LAST_SUPERUSER', 'INTERNAL'];

export function useApiError() {
  const t = i18n.global.t;

  return (error: unknown, fallbackKey = 'common.unknownError'): string => {
    const code = apiErrorCode(error);
    const message = apiErrorMessage(error);

    if (code && TRANSLATED_CODES.includes(code)) {
      const key = `error.${code}`;
      const translated = t(key);
      if (translated !== key) {
        return translated;
      }
    }

    return message || t(fallbackKey);
  };
}
