// Weather Service — uses Open-Meteo (free, no API key required)
// Results are cached briefly so a page does not hammer the upstream API, but
// the TTL is short enough that the widget actually reflects changing weather.
// A manual refresh (`?refresh=1`) always bypasses the cache.

const CACHE_TTL_MS = 5 * 60 * 1000;

interface WeatherData {
  temp: number;
  feelsLike: number;
  humidity: number;
  wind: number;
  condition: string;
  icon: string;
  high: number;
  low: number;
  rainChance: number;
  forecast: { day: string; high: number; low: number; condition: string; icon: string; rainChance: number }[];
  cached: boolean;
  fetchedAt: string;
}

const cache = new Map<string, { data: WeatherData; expires: number }>();

const WMO_CODES: Record<number, { condition: string; icon: string }> = {
  0: { condition: 'Clear Sky', icon: 'sun' },
  1: { condition: 'Mostly Sunny', icon: 'sun' },
  2: { condition: 'Partly Cloudy', icon: 'cloud-sun' },
  3: { condition: 'Cloudy', icon: 'cloud' },
  45: { condition: 'Foggy', icon: 'cloud-fog' },
  48: { condition: 'Freezing Fog', icon: 'cloud-fog' },
  51: { condition: 'Light Drizzle', icon: 'cloud-drizzle' },
  53: { condition: 'Drizzle', icon: 'cloud-drizzle' },
  55: { condition: 'Heavy Drizzle', icon: 'cloud-drizzle' },
  61: { condition: 'Light Rain', icon: 'cloud-rain' },
  63: { condition: 'Rain', icon: 'cloud-rain' },
  65: { condition: 'Heavy Rain', icon: 'cloud-rain' },
  71: { condition: 'Light Snow', icon: 'cloud-snow' },
  73: { condition: 'Snow', icon: 'cloud-snow' },
  75: { condition: 'Heavy Snow', icon: 'cloud-snow' },
  80: { condition: 'Rain Showers', icon: 'cloud-rain-wind' },
  81: { condition: 'Rain Showers', icon: 'cloud-rain-wind' },
  82: { condition: 'Violent Showers', icon: 'cloud-rain-wind' },
  95: { condition: 'Thunderstorm', icon: 'cloud-lightning' },
  96: { condition: 'Thunderstorm + Hail', icon: 'cloud-lightning' },
  99: { condition: 'Severe Thunderstorm', icon: 'cloud-lightning' },
};

function describe(code: number) {
  return WMO_CODES[code] || { condition: 'Unknown', icon: 'cloud' };
}

const DEFAULTS: WeatherData = {
  temp: 28, feelsLike: 30, humidity: 62, wind: 12,
  condition: 'Partly Cloudy', icon: 'cloud-sun', high: 31, low: 19,
  rainChance: 10,
  forecast: [],
  cached: false,
  fetchedAt: new Date().toISOString(),
};

const GEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // city coords rarely change
const geoCache = new Map<string, { lat: number; lon: number; expires: number }>();

export class WeatherService {
  // Resolve a city/district name to coordinates (Open-Meteo geocoding, cached 24h)
  private async geocode(city: string): Promise<{ lat: number; lon: number } | null> {
    const key = city.toLowerCase().trim();
    const hit = geoCache.get(key);
    if (hit && hit.expires > Date.now()) return { lat: hit.lat, lon: hit.lon };

    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
      const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return null;
      const json: any = await res.json();
      const first = json.results?.[0];
      if (!first) return null;
      const coords = { lat: first.latitude, lon: first.longitude };
      geoCache.set(key, { ...coords, expires: Date.now() + GEO_CACHE_TTL_MS });
      return coords;
    } catch {
      return null;
    }
  }

  // Weather for a named city/district (falls back to Pune coords)
  async getWeatherForCity(city?: string, state?: string, force = false): Promise<WeatherData> {
    let coords: { lat: number; lon: number } | null = null;
    if (city) coords = await this.geocode(city);
    if (!coords && state) coords = await this.geocode(state);
    return this.getWeather(coords?.lat, coords?.lon, force);
  }

  async getWeather(lat?: number, lon?: number, force = false): Promise<WeatherData> {
    const key = `${lat ?? 'na'},${lon ?? 'na'}`;

    // 1. Fresh cache? A manual refresh (`force`) bypasses it so the button
    //    actually asks Open-Meteo for a new reading.
    const hit = cache.get(key);
    if (!force && hit && hit.expires > Date.now()) {
      return { ...hit.data, cached: true };
    }

    try {
      const la = lat ?? 18.5204;  // default: Pune, Maharashtra
      const lo = lon ?? 73.8567;
      // 8 days so today (index 0) plus a full 7-day forecast can be returned.
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}` +
        `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
        `&timezone=auto&forecast_days=8`;

      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`Weather API responded ${res.status}`);
      const json: any = await res.json();

      const cur = json.current;
      const desc = describe(cur?.weather_code ?? 2);
      const rainAt = (i: number) => {
        const value = json.daily?.precipitation_probability_max?.[i];
        return value == null ? 0 : Math.round(Number(value));
      };
      const data: WeatherData = {
        temp: Math.round(cur.temperature_2m),
        feelsLike: Math.round(cur.apparent_temperature),
        humidity: Math.round(cur.relative_humidity_2m),
        wind: Math.round(cur.wind_speed_10m),
        condition: desc.condition,
        icon: desc.icon,
        high: Math.round(json.daily.temperature_2m_max?.[0] ?? cur.temperature_2m + 3),
        low: Math.round(json.daily.temperature_2m_min?.[0] ?? cur.temperature_2m - 6),
        rainChance: rainAt(0),
        // Today is index 0, so skip it: the UI already shows today above and
        // the forecast strip should carry the next seven days.
        forecast: (json.daily?.time || []).slice(1, 8).map((t: string, i: number) => {
          const d = describe(json.daily.weather_code?.[i + 1] ?? 0);
          return {
            day: new Date(t).toLocaleDateString('en-IN', { weekday: 'short' }),
            high: Math.round(json.daily.temperature_2m_max[i + 1]),
            low: Math.round(json.daily.temperature_2m_min[i + 1]),
            condition: d.condition,
            icon: d.icon,
            rainChance: rainAt(i + 1),
          };
        }),
        cached: false,
        fetchedAt: new Date().toISOString(),
      };

      cache.set(key, { data, expires: Date.now() + CACHE_TTL_MS });
      return data;
    } catch (err) {
      // 2. Stale cache is better than nothing
      if (hit) return { ...hit.data, cached: true };
      // 3. Graceful defaults — never break the UI
      return { ...DEFAULTS, cached: true, fetchedAt: new Date().toISOString() };
    }
  }
}

export const weatherService = new WeatherService();
