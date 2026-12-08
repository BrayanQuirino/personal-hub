import { parseAppleWeatherReading } from './schema.js';

const CACHE_KEY = 'personal-hub:weather:v1';
const APPLE_CACHE_KEY = 'personal-hub:apple-weather:v1';
const REFRESH_MS = 30 * 60000;
export const DEFAULT_WEATHER_LOCATION = Object.freeze({ label: 'Mexico City', latitude: 19.43, longitude: -99.13 });
const cacheKey = location => `${location.latitude.toFixed(2)},${location.longitude.toFixed(2)}`;

export function readAppleWeather(storage) {
  try {
    const input = storage.getItem(APPLE_CACHE_KEY);
    return input === null ? null : parseAppleWeatherReading(input);
  } catch { return null; }
}

export function saveAppleWeather(storage, input) {
  const reading = parseAppleWeatherReading(input);
  if (reading.observedAt < (readAppleWeather(storage)?.observedAt ?? 0)) {
    throw new Error('This reading is older than the saved reading.');
  }
  storage.setItem(APPLE_CACHE_KEY, input.trim());
}

export function clearAppleWeather(storage) {
  storage.removeItem(APPLE_CACHE_KEY);
}

export function weatherDescription(code) {
  if (code === 0) return 'Clear sky';
  if ([1, 2, 3].includes(code)) return 'Cloudy';
  if ([45, 48].includes(code)) return 'Fog';
  if ([51, 53, 55, 56, 57].includes(code)) return 'Drizzle';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'Rain';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Snow';
  if ([95, 96, 99].includes(code)) return 'Thunderstorms';
  return 'Current conditions';
}

export function createWeatherClient(storage, fetcher = fetch) {
  let memory = null, pending = null, pendingKey = null, activeController = null, generation = 0, lastAttempt = 0;
  try {
    const item = JSON.parse(storage.getItem(CACHE_KEY));
    if (item && typeof item.key === 'string' && Number.isFinite(item.temperature) && Number.isFinite(item.code) &&
      Number.isFinite(item.fetchedAt) && Number.isFinite(item.observedAt)) memory = item;
  } catch { /* A weather cache failure must not affect personal data. */ }
  function cached(location) { return memory?.key === cacheKey(location) ? memory : null; }
  return {
    cached,
    clear() { generation++; activeController?.abort(); memory = null; lastAttempt = 0; try { storage.removeItem(CACHE_KEY); } catch { /* optional cache */ } },
    async refresh(location) {
      const prior = cached(location), now = Date.now();
      if (prior && now - prior.fetchedAt >= 0 && now - prior.fetchedAt < REFRESH_MS) return prior;
      if (pending && pendingKey === cacheKey(location)) return pending;
      if (pending) await pending.catch(() => {});
      if (now - lastAttempt < 60000) { if (prior) return prior; throw new Error('Weather is temporarily unavailable. Try again in a minute.'); }
      lastAttempt = now;
      const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 10000);
      activeController = controller;
      const requestedKey = cacheKey(location), requestedGeneration = generation;
      pendingKey = requestedKey;
      const params = new URLSearchParams({ latitude: location.latitude.toFixed(2), longitude: location.longitude.toFixed(2),
        current: 'temperature_2m,weather_code', timeformat: 'unixtime', forecast_days: '1' });
      pending = (async () => {
        try {
          const response = await fetcher(`https://api.open-meteo.com/v1/forecast?${params}`, {
            signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
          if (!response.ok) throw new Error('Weather service unavailable.');
          const result = await response.json(), current = result.current;
          if (!current || !Number.isFinite(current.temperature_2m) || !Number.isFinite(current.weather_code) || !Number.isFinite(current.time)) {
            throw new Error('Weather response could not be read.');
          }
          if (requestedGeneration !== generation) throw new Error('Weather configuration changed.');
          memory = { key: requestedKey, temperature: current.temperature_2m, code: current.weather_code,
            observedAt: current.time * 1000, fetchedAt: Date.now() };
          try { storage.setItem(CACHE_KEY, JSON.stringify(memory)); } catch { /* display in memory */ }
          return memory;
        } finally { clearTimeout(timeout); pending = null; pendingKey = null; activeController = null; }
      })();
      return pending;
    }
  };
}
