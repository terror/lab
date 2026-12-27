import { calendarDays } from '@lab/client/time';

import { shortDate } from './format';

const clock = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
});

const month = new Intl.DateTimeFormat('en-US', { month: 'long' });

const monthYear = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
});

export function dayTime(value: number | string, now = new Date()) {
  const date = new Date(value);

  const time = clock.format(date).replace('\u202f', ' ');

  const days = calendarDays(date, now);

  if (days <= 0) {
    return { day: 'today', time };
  }

  return { day: days === 1 ? 'yesterday' : shortDate(date, now), time };
}

export function period(value: string, now: Date) {
  const date = new Date(value);

  const days = calendarDays(date, now);

  if (days <= 0) {
    return 'Today';
  }

  if (days === 1) {
    return 'Yesterday';
  }

  if (days <= 7) {
    return 'Previous 7 days';
  }

  if (days <= 30) {
    return 'Previous 30 days';
  }

  return date.getFullYear() === now.getFullYear()
    ? month.format(date)
    : monthYear.format(date);
}

export function duration(milliseconds: number) {
  const seconds = Math.max(1, Math.round(milliseconds / 1_000));

  if (seconds < 60) {
    return `${seconds}s`;
  }

  const minutes = Math.floor(seconds / 60);

  if (minutes < 60) {
    return `${minutes}m ${seconds % 60}s`;
  }

  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
