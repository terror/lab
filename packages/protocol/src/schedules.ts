export const weekdays = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const LAST_DAY_IN_EVERY_MONTH = 28;

const list = new Intl.ListFormat('en');

const ordinals = new Intl.PluralRules('en', { type: 'ordinal' });

const suffixes: Partial<Record<Intl.LDMLPluralRule, string>> = {
  few: 'rd',
  one: 'st',
  two: 'nd',
};

function number(field: string, max: number) {
  const value = /^\d{1,2}$/.test(field) ? Number(field) : undefined;

  return value !== undefined && value <= max ? value : undefined;
}

function step(field: string, total: number) {
  const size = Number(/^\*\/(\d{1,2})$/.exec(field)?.[1]);

  return size > 1 && total % size === 0 ? size : undefined;
}

export function clockTime(hour: number, minute: number) {
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

function times(minute: string, hour: string) {
  const at = number(minute, 59);

  const hours = hour.split(',').map((value) => number(value, 23));

  if (at === undefined || hours.includes(undefined)) {
    return undefined;
  }

  const shown = hours
    .flatMap((value) => value ?? [])
    .toSorted((a, b) => a - b)
    .map((value) => clockTime(value, at));

  return list.format(new Set(shown));
}

function weekday(field: string) {
  const index = weekdays.findIndex(
    (day) => day.slice(0, 3).toLowerCase() === field.toLowerCase()
  );

  return index === -1 ? number(field, 7) : index;
}

function weekdayRange(field: string) {
  const [from, to, ...rest] = field.split('-').map(weekday);

  if (from === undefined || rest.length > 0) {
    return undefined;
  }

  if (!field.includes('-')) {
    return [from % 7];
  }

  return to === undefined || to < from
    ? undefined
    : Array.from({ length: to - from + 1 }, (_, offset) => (from + offset) % 7);
}

export function chosenWeekdays(field: string) {
  const ranges = field.split(',').map(weekdayRange);

  return ranges.includes(undefined)
    ? undefined
    : new Set(ranges.flatMap((range) => range ?? []));
}

function onWeekdays(field: string) {
  const chosen = chosenWeekdays(field);

  if (!chosen) {
    return undefined;
  }

  if (chosen.size === 7) {
    return 'Every day';
  }

  if (chosen.size === 5 && !chosen.has(0) && !chosen.has(6)) {
    return 'Every weekday';
  }

  const names = [1, 2, 3, 4, 5, 6, 0]
    .filter((day) => chosen.has(day))
    .map((day) => weekdays[day] ?? '');

  return `Every ${list.format(names)}`;
}

function onDate(day: string, month: string) {
  const date = number(day, LAST_DAY_IN_EVERY_MONTH);

  if (!date) {
    return undefined;
  }

  if (month === '*') {
    return `On the ${date}${suffixes[ordinals.select(date)] ?? 'th'} of every month`;
  }

  const name = months[(number(month, 12) ?? 0) - 1];

  return name && `Every year on ${name} ${date}`;
}

function days(day: string, month: string, week: string) {
  if (day === '*' && month === '*') {
    return week === '*' ? 'Every day' : onWeekdays(week);
  }

  return week === '*' ? onDate(day, month) : undefined;
}

function interval(minute: string, hour: string) {
  if (hour === '*') {
    const minutes = step(minute, 60);

    if (minutes) {
      return `Every ${minutes} minutes`;
    }

    if (minute === '*') {
      return 'Every minute';
    }

    return number(minute, 59) === 0 ? 'Every hour' : undefined;
  }

  const hours = step(hour, 24);

  return hours && number(minute, 59) === 0 ? `Every ${hours} hours` : undefined;
}

export function zoneName(timezone: string) {
  const [area, ...place] = timezone.split('/');

  return place.length === 0 || area === 'Etc'
    ? timezone
    : `${place.at(-1)?.replaceAll('_', ' ')} time`;
}

const ONCE = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;

export function onceAt(cron: string) {
  const parts = ONCE.exec(cron)?.slice(1).map(Number);

  if (!parts) {
    return undefined;
  }

  const [year = 0, month = 0, day = 0, hour = 0, minute = 0] = parts;

  const date = new Date(Date.UTC(year, month - 1, day));

  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? { date, hour, minute }
    : undefined;
}

const onceDay = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'full',
  timeZone: 'UTC',
});

export function scheduleWords(cron: string, timezone: string) {
  const once = onceAt(cron);

  if (once) {
    const { date, hour, minute } = once;

    return `Once on ${onceDay.format(date)} at ${clockTime(hour, minute)}, ${zoneName(timezone)}`;
  }

  const [minute = '', hour = '', day = '', month = '', week = '', ...rest] =
    cron.trim().split(/\s+/);

  if (rest.length > 0) {
    return undefined;
  }

  if (day === '*' && month === '*' && week === '*') {
    const repeated = interval(minute, hour);

    if (repeated) {
      return repeated;
    }
  }

  const on = days(day, month, week);

  const at = times(minute, hour);

  return on && at && `${on} at ${at}, ${zoneName(timezone)}`;
}
