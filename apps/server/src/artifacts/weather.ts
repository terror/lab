import { z } from 'zod';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

const FRESH_MS = 15 * 60_000;

const CACHE_LIMIT = 500;

export const weatherQuery = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  units: z.enum(['metric', 'imperial']).default('metric'),
});

type WeatherQuery = z.infer<typeof weatherQuery>;

const numbers = z.array(z.number().nullable());

const forecastSchema = z.object({
  current: z.object({
    apparent_temperature: z.number(),
    is_day: z.number(),
    precipitation: z.number(),
    relative_humidity_2m: z.number(),
    temperature_2m: z.number(),
    time: z.string(),
    weather_code: z.number(),
    wind_speed_10m: z.number(),
  }),
  daily: z.object({
    precipitation_probability_max: numbers,
    sunrise: z.array(z.string()),
    sunset: z.array(z.string()),
    temperature_2m_max: numbers,
    temperature_2m_min: numbers,
    time: z.array(z.string()),
    weather_code: numbers,
  }),
  hourly: z.object({
    is_day: numbers,
    precipitation_probability: numbers,
    temperature_2m: numbers,
    time: z.array(z.string()),
    weather_code: numbers,
  }),
});

type Forecast = z.infer<typeof forecastSchema>;

const skies = [
  { condition: 'Clear', icon: 'sun', night: 'moon', upTo: 0 },
  {
    condition: 'Partly cloudy',
    icon: 'cloud-sun',
    night: 'cloud-moon',
    upTo: 2,
  },
  { condition: 'Cloudy', icon: 'cloud', upTo: 3 },
  { condition: 'Fog', icon: 'cloud-fog', upTo: 48 },
  { condition: 'Drizzle', icon: 'cloud-drizzle', upTo: 57 },
  { condition: 'Rain', icon: 'cloud-rain', upTo: 67 },
  { condition: 'Snow', icon: 'cloud-snow', upTo: 77 },
  { condition: 'Showers', icon: 'cloud-rain', upTo: 82 },
  { condition: 'Snow', icon: 'cloud-snow', upTo: 86 },
  { condition: 'Thunderstorm', icon: 'cloud-lightning', upTo: 99 },
];

function sky(code: number | null | undefined, day = true) {
  const { condition, icon, night } = skies.find(
    ({ upTo }) => (code ?? 3) <= upTo
  ) ?? { condition: 'Cloudy', icon: 'cloud' };

  return { condition, icon: day ? icon : (night ?? icon) };
}

function weatherOf({ current, daily, hourly }: Forecast) {
  const from = hourly.time.findIndex((time) => time > current.time);

  return {
    days: daily.time.map((date, index) => ({
      ...sky(daily.weather_code[index]),
      date,
      high: daily.temperature_2m_max[index] ?? null,
      low: daily.temperature_2m_min[index] ?? null,
      rainChance: daily.precipitation_probability_max[index] ?? null,
      sunrise: daily.sunrise[index] ?? null,
      sunset: daily.sunset[index] ?? null,
    })),
    hours: hourly.time
      .map((time, index) => ({
        ...sky(hourly.weather_code[index], hourly.is_day[index] !== 0),
        rainChance: hourly.precipitation_probability[index] ?? null,
        temperature: hourly.temperature_2m[index] ?? null,
        time,
      }))
      .slice(Math.max(from, 0), Math.max(from, 0) + 24),
    now: {
      ...sky(current.weather_code, current.is_day !== 0),
      feelsLike: current.apparent_temperature,
      humidity: current.relative_humidity_2m,
      rain: current.precipitation,
      temperature: current.temperature_2m,
      time: current.time,
      wind: current.wind_speed_10m,
    },
  };
}

export type Weather = ReturnType<typeof weatherOf>;

async function fetchWeather({ latitude, longitude, units }: WeatherQuery) {
  const query = new URLSearchParams({
    current:
      'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,is_day',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
    hourly: 'temperature_2m,precipitation_probability,weather_code,is_day',
    latitude: latitude.toFixed(2),
    longitude: longitude.toFixed(2),
    timezone: 'auto',
    ...(units === 'imperial' && {
      precipitation_unit: 'inch',
      temperature_unit: 'fahrenheit',
      wind_speed_unit: 'mph',
    }),
  });

  const response = await fetch(`${FORECAST_URL}?${query.toString()}`, {
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`The forecast answered ${response.status}`);
  }

  return weatherOf(forecastSchema.parse(await response.json()));
}

const cached = new Map<string, { at: number; weather: Promise<Weather> }>();

export async function readWeather(query: WeatherQuery) {
  const key = [
    query.latitude.toFixed(2),
    query.longitude.toFixed(2),
    query.units,
  ].join();

  const kept = cached.get(key);

  if (kept && Date.now() - kept.at < FRESH_MS) {
    return kept.weather;
  }

  const weather = fetchWeather(query);

  cached.delete(key);
  cached.set(key, { at: Date.now(), weather });

  for (const oldest of [...cached.keys()].slice(0, -CACHE_LIMIT)) {
    cached.delete(oldest);
  }

  try {
    return await weather;
  } catch (error) {
    if (cached.get(key)?.weather === weather) {
      cached.delete(key);
    }

    throw error;
  }
}
