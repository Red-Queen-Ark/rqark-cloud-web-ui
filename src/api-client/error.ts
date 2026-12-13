import type { UtilsErrorResponse } from '@/api/types.gen';

function asErrorResponse(error: unknown): UtilsErrorResponse | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  return error as UtilsErrorResponse;
}

export function apiErrorCode(error: unknown): string | undefined {
  return asErrorResponse(error)?.error?.code;
}

export function apiErrorMessage(error: unknown): string | undefined {
  const message = asErrorResponse(error)?.error?.message;
  return typeof message === 'string' && message !== '' ? message : undefined;
}
