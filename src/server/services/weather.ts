import { z } from "zod";
import { WEATHER_CACHE_TTL_MS, WEATHER_MANUAL_COOLDOWN_MS } from "@/lib/config";
import type { Coordinates, EmergencyIncident, Scenario } from "@/types/operations";

const numeric = z.number();
const payload = z.object({
  current: z.object({ time: z.string(), interval: numeric.positive(), temperature_2m: numeric, relative_humidity_2m: numeric,
    precipitation: numeric.nonnegative(), rain: numeric.nonnegative(), wind_speed_10m: numeric, wind_direction_10m: numeric, weather_code: numeric }),
  hourly: z.object({ time: z.array(z.string()), precipitation: z.array(numeric), temperature_2m: z.array(numeric), weather_code: z.array(numeric) }),
});
export type WeatherReport = {
  state: "Live API" | "Cached" | "Unavailable"; current?: z.infer<typeof payload>["current"];
  hourly: { time: string; precipitation: number; temperature: number; code: number }[]; fetchedAt?: string; error?: string;
};
function limits(value: string | undefined, fallback: number[]) {
  const parsed = value?.split(",").map(Number);
  return parsed?.length === 4 && parsed.every((entry, index) => Number.isFinite(entry) && entry > (parsed[index - 1] ?? 0)) ? parsed : fallback;
}
export const weatherThresholds = { rainRate: limits(process.env.WEATHER_RAIN_THRESHOLDS, [2, 8, 20, 40]),
  wind: limits(process.env.WEATHER_WIND_THRESHOLDS, [25, 40, 60, 85]), forecastRain: limits(process.env.WEATHER_FORECAST_THRESHOLDS, [8, 25, 55, 100]) };
export const riskClasses = ["Normal", "Advisory", "Elevated", "High", "Critical"] as const;
export function weatherRisk(report: WeatherReport, incident: EmergencyIncident, closures: number, thresholds = weatherThresholds) {
  const current = report.current;
  if (!current) return undefined;
  const rate = current.rain * 3600 / current.interval;
  const forecast = report.hourly.reduce((total, hour) => total + hour.precipitation, 0);
  const metric = (thresholds: number[], value: number) => thresholds.filter(limit => value >= limit).length;
  let score = Math.max(metric(thresholds.rainRate, rate), metric(thresholds.wind, current.wind_speed_10m), metric(thresholds.forecastRain, forecast));
  if (score >= 1 && incident.severity === "Critical" && closures > 0) score = Math.min(4, score + 1);
  return { level: riskClasses[score], rate, forecast, closures, recommendation: score >= 2
    ? "Review exposed operations and monitor verified local advisories." : "Continue monitoring forecasts and known restrictions." };
}
export function weatherConditions(code: number) {
  if (code === 0) return "Clear";
  if (code <= 3) return "Cloud cover";
  if (code <= 48) return "Fog";
  if (code <= 57) return "Drizzle";
  if (code <= 67) return "Rain";
  if (code <= 77) return "Snow";
  if (code <= 86) return "Showers";
  return "Thunderstorms";
}

export function weatherService(read: typeof fetch = fetch, timeout = 5500, clock = Date.now) {
  const cache = new Map<string, WeatherReport>();
  const pending = new Map<string, Promise<WeatherReport>>();
  const attempts = new Map<string, number>();
  return async (location: Coordinates, refresh = false): Promise<WeatherReport> => {
    const key = location.map(value => value.toFixed(2)).join(",");
    const stored = cache.get(key);
    if (pending.has(key)) return pending.get(key)!;
    const last = attempts.get(key) ?? 0;
    if (attempts.has(key) && clock() - last < (refresh ? WEATHER_MANUAL_COOLDOWN_MS : WEATHER_CACHE_TTL_MS)) return stored
      ? { ...stored, state: "Cached" } : { state: "Unavailable", hourly: [], error: "Waiting for the next provider retry." };
    attempts.set(key, clock());
    const request = (async (): Promise<WeatherReport> => {
      try {
        const query = new URLSearchParams({ latitude: String(location[0]), longitude: String(location[1]), timezone: "GMT",
          current: "temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m,wind_direction_10m,weather_code",
          hourly: "temperature_2m,precipitation,weather_code", forecast_hours: "24" });
        const response = await read(`https://api.open-meteo.com/v1/forecast?${query}`, { cache: "no-store", signal: AbortSignal.timeout(timeout) });
        if (!response.ok) throw new Error("Weather unavailable.");
        const { current, hourly } = payload.parse(await response.json());
        if (hourly.time.length < 1 || [hourly.precipitation, hourly.temperature_2m, hourly.weather_code].some(row => row.length !== hourly.time.length)) throw new Error("Invalid forecast data.");
        const result: WeatherReport = { state: "Live API", current, fetchedAt: new Date(clock()).toISOString(),
          hourly: hourly.time.map((time, index) => ({ time, precipitation: hourly.precipitation[index], temperature: hourly.temperature_2m[index], code: hourly.weather_code[index] })) };
        cache.set(key, result);
        return result;
      } catch {
        return stored ? { ...stored, state: "Cached", error: "Open-Meteo did not respond with valid data." }
          : { state: "Unavailable", hourly: [], error: "Live Open-Meteo data is currently unavailable." };
      }
    })();
    pending.set(key, request);
    return request.finally(() => pending.delete(key));
  };
}
const weatherGlobal = globalThis as typeof globalThis & { safeReachWeather?: ReturnType<typeof weatherService> };
export const getWeather = weatherGlobal.safeReachWeather ??= weatherService();
export function recordWeatherRisk(scenario: Scenario, incidentId: string, level: typeof riskClasses[number]) {
  if (scenario.weatherRisk?.[incidentId] === level) return { scenario, changed: false };
  return { scenario: { ...scenario, weatherRisk: { ...scenario.weatherRisk, [incidentId]: level } }, changed: scenario.weatherRisk?.[incidentId] !== undefined || riskClasses.indexOf(level) >= 2 };
}
