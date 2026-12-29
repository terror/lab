const thisYear = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
});

const otherYear = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const currencyFormat = {
  currency: 'USD',
  style: 'currency',
} as const satisfies Intl.NumberFormatOptions;

const preciseFormat = {
  ...currencyFormat,
  maximumFractionDigits: 4,
  minimumFractionDigits: 4,
} as const satisfies Intl.NumberFormatOptions;

const priceFormat = {
  ...currencyFormat,
  maximumFractionDigits: 3,
  minimumFractionDigits: 2,
  trailingZeroDisplay: 'stripIfInteger',
} as const satisfies Intl.NumberFormatOptions;

export const compactFormat = {
  maximumFractionDigits: 1,
  notation: 'compact',
} as const satisfies Intl.NumberFormatOptions;

const currency = new Intl.NumberFormat('en-US', currencyFormat);

const precise = new Intl.NumberFormat('en-US', preciseFormat);

const price = new Intl.NumberFormat('en-US', priceFormat);

const compact = new Intl.NumberFormat('en-US', compactFormat);

const sizeUnits = ['B', 'KB', 'MB', 'GB'] as const;

const sizeNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

export function homePath(path: string) {
  return path.replace(/^\/Users\/[^/]+/, '~');
}

export function shortDate(value: string | number | Date, now = new Date()) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const format =
    date.getFullYear() === now.getFullYear() ? thisYear : otherYear;

  return format.format(date);
}

export function calendarDate(value: string, now = new Date()) {
  const [year = Number.NaN, month = 1, day = 1] = value.split('-').map(Number);

  return shortDate(new Date(year, month - 1, day), now);
}

export function formatBytes(size: number) {
  const power = sizeUnits.findIndex(
    (_, index) =>
      index === sizeUnits.length - 1 || size / 1000 ** index < 999.95
  );

  return `${sizeNumber.format(size / 1000 ** power)} ${sizeUnits[power]}`;
}

export function spendFormat(value: number) {
  return value > 0 && value < 1 ? preciseFormat : currencyFormat;
}

export function formatSpend(value: number) {
  return value > 0 && value < 1
    ? precise.format(value)
    : currency.format(value);
}

export function formatPrice(value: number) {
  return price.format(value);
}

export function formatCompact(value: number) {
  return compact.format(value);
}

export function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function capitalized(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function withinSentence(label: string) {
  return label.replace(/^[A-Z](?=[a-z])/, (first) => first.toLowerCase());
}
