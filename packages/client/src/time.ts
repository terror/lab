const MINUTE = 60_000;

const HOUR = 60 * MINUTE;

const DAY = 24 * HOUR;

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });

const monthDay = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
});

const named: Record<string, string> = {
  '-1 day': 'yesterday',
  '0 minute': 'this minute',
  '1 day': 'tomorrow',
};

function dayNumber(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;
}

export function calendarDays(from: Date, to: Date) {
  return dayNumber(to) - dayNumber(from);
}

export function ago(value: string, now = Date.now()) {
  const date = new Date(value);
  const elapsed = now - date.getTime();
  const days = calendarDays(date, new Date(now));

  if (elapsed < HOUR) {
    return `${Math.max(1, Math.round(elapsed / MINUTE))}m`;
  }

  if (elapsed < DAY || days === 0) {
    return `${Math.round(elapsed / HOUR)}h`;
  }

  if (days === 1) {
    return 'Yesterday';
  }

  if (days < 7) {
    return weekday.format(date);
  }

  return monthDay.format(date);
}

function distance(from: Date, to: Date) {
  const delta = to.getTime() - from.getTime();
  const days = calendarDays(from, to);

  if (Math.abs(delta) >= DAY && days !== 0) {
    return { count: days, unit: 'day' };
  }

  return Math.abs(delta) >= HOUR
    ? { count: Math.round(delta / HOUR), unit: 'hour' }
    : { count: Math.round(delta / MINUTE), unit: 'minute' };
}

export function untilRun(at: string, now = Date.now()) {
  const { count, unit } = distance(new Date(now), new Date(at));

  const amount = `${Math.abs(count)} ${unit}${Math.abs(count) === 1 ? '' : 's'}`;

  return (
    named[`${count} ${unit}`] ?? (count < 0 ? `${amount} ago` : `in ${amount}`)
  );
}
