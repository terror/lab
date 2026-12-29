import { plural, shortDate } from './format';

const MINUTE = 60_000;

const HOUR = 60 * MINUTE;

const DAY = 24 * HOUR;

const clock = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
});

const month = new Intl.DateTimeFormat('en-US', { month: 'long' });

const monthYear = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
});

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });

const named: Record<string, string> = {
  '-1 day': 'yesterday',
  '0 minute': 'this minute',
  '1 day': 'tomorrow',
};

function dayNumber(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;
}

function calendarDays(from: Date, to: Date) {
  return dayNumber(to) - dayNumber(from);
}

export function dayTime(value: number | string, now = new Date()) {
  const date = new Date(value);

  const time = clock.format(date).replace('\u202f', ' ');

  const days = calendarDays(date, now);

  if (days <= 0) {
    return { day: 'today', time };
  }

  return { day: days === 1 ? 'yesterday' : shortDate(date, now), time };
}

export function period(value: number | string, now: Date) {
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

export function ago(value: string, now = Date.now()) {
  const date = new Date(value);
  const elapsed = now - date.getTime();
  const days = calendarDays(date, new Date(now));

  if (elapsed < HOUR) {
    return `${Math.max(1, Math.floor(elapsed / MINUTE))}m`;
  }

  if (elapsed < DAY || days === 0) {
    return `${Math.floor(elapsed / HOUR)}h`;
  }

  if (days === 1) {
    return 'Yesterday';
  }

  if (days < 7) {
    return weekday.format(date);
  }

  return shortDate(date, new Date(now));
}

function distance(from: Date, to: Date) {
  const delta = to.getTime() - from.getTime();
  const minutes = Math.round(delta / MINUTE);
  const hours = Math.round(delta / HOUR);
  const days = calendarDays(from, to);

  if (Math.abs(minutes) < 60) {
    return { count: minutes, unit: 'minute' };
  }

  return Math.abs(hours) < 24 || days === 0
    ? { count: Math.max(-23, Math.min(23, hours)), unit: 'hour' }
    : { count: days, unit: 'day' };
}

export function untilRun(at: string, now = Date.now()) {
  const { count, unit } = distance(new Date(now), new Date(at));

  const amount = plural(Math.abs(count), unit);

  return (
    named[`${count} ${unit}`] ?? (count < 0 ? `${amount} ago` : `in ${amount}`)
  );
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
