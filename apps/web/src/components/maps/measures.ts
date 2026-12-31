const MILE = 1_609.344;

const FOOT = 0.3048;

const mileRegions = new Set(['GB', 'LR', 'US']);

const precise = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function travelTime(seconds: number) {
  const minutes = Math.ceil(seconds / 60);

  if (minutes < 60) {
    return `${minutes} min`;
  }

  const hours = `${Math.floor(minutes / 60)} hr`;

  return minutes % 60 === 0 ? hours : `${hours} ${minutes % 60} min`;
}

export function travelDistance(meters: number, locale: string) {
  const { region = '' } = new Intl.Locale(locale).maximize();

  if (!mileRegions.has(region)) {
    return meters < 1_000
      ? `${whole.format(meters)} m`
      : `${precise.format(meters / 1_000)} km`;
  }

  return meters < MILE / 10
    ? `${whole.format(meters / FOOT)} ft`
    : `${precise.format(meters / MILE)} mi`;
}
