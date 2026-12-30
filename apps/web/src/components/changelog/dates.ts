const day = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'long' });

const month = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
});

const weekday = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'long',
  weekday: 'long',
});

function local(date: string) {
  const [year = 0, monthNumber = 1, dayNumber = 1] = date
    .split('-')
    .map(Number);

  return new Date(year, monthNumber - 1, dayNumber);
}

export function dayName(date: string) {
  return day.format(local(date));
}

export function monthName(date: string) {
  return month.format(local(date));
}

export function weekdayName(date: string) {
  return weekday.format(local(date));
}

export function daysIn(date: string) {
  const first = local(date);

  const length = new Date(
    first.getFullYear(),
    first.getMonth() + 1,
    0
  ).getDate();

  return {
    days: Array.from(
      { length },
      (_, index) => `${date}-${String(index + 1).padStart(2, '0')}`
    ),
    offset: first.getDay(),
  };
}
