export const DATE_TIME_FALLBACK = '—';

const DATE_SEPARATOR = '-';
const TIME_SEPARATOR = ':';
const DATE_TIME_SEPARATOR = ' ';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatDateTime(value?: string | null): string {
  if (!value) {
    return DATE_TIME_FALLBACK;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return DATE_TIME_FALLBACK;
  }

  const datePart = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join(DATE_SEPARATOR);
  const timePart = [pad(date.getHours()), pad(date.getMinutes()), pad(date.getSeconds())].join(TIME_SEPARATOR);

  return `${datePart}${DATE_TIME_SEPARATOR}${timePart}`;
}

export function formatClock(hour: number, minute: number): string {
  return `${pad(hour)}:${pad(minute)}`;
}
