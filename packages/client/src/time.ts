const MINUTE = 60_000;

const HOUR = 60 * MINUTE;

const DAY = 24 * HOUR;

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });

const monthDay = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
});

const minute = ['minute', MINUTE] as const;

const units = [['day', DAY], ['hour', HOUR], minute] as const;

const named: Record<string, string> = {
  '-1 day': 'yesterday',
  '0 minute': 'this minute',
  '1 day': 'tomorrow',
};

export function ago(value: string, now = Date.now()) {
  const elapsed = now - new Date(value).getTime();

  if (elapsed < HOUR) {
    return `${Math.max(1, Math.round(elapsed / MINUTE))}m`;
  }

  if (elapsed < DAY) {
    return `${Math.round(elapsed / HOUR)}h`;
  }

  if (elapsed < 2 * DAY) {
    return 'Yesterday';
  }

  if (elapsed < 7 * DAY) {
    return weekday.format(new Date(value));
  }

  return monthDay.format(new Date(value));
}

export function untilRun(at: string, now = Date.now()) {
  const delta = new Date(at).getTime() - now;

  const [unit, size] = units.find(([, ms]) => Math.abs(delta) >= ms) ?? minute;

  const count = Math.round(delta / size);

  const amount = `${Math.abs(count)} ${unit}${Math.abs(count) === 1 ? '' : 's'}`;

  return (
    named[`${count} ${unit}`] ?? (count < 0 ? `${amount} ago` : `in ${amount}`)
  );
}
