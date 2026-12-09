"use client";

import { CloudRain, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, IconButton, Panel } from "@/components/ui/primitives";
import { useOperations } from "@/store/operations";
import type { WeatherReport } from "@/server/services/weather";

type WeatherView = { weather: WeatherReport; risk?: { level: string; recommendation: string; forecast: number } };
const conditions = (code: number) => code === 0 ? "Clear" : code <= 3 ? "Cloud cover" :
  code <= 48 ? "Fog" : code <= 57 ? "Drizzle" : code <= 67 ? "Rain" : code <= 86 ? "Showers" : "Thunderstorms";
const local = (time?: string) => time ? new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(time)) : "—";

export function WeatherPanel({ expanded = false }: { expanded?: boolean }) {
  const incidentId = useOperations(state => state.preferences.operationId);
  const [results, setResults] = useState<Record<string, WeatherView>>({});
  const [refresh, setRefresh] = useState(0);
  const [requesting, setRequesting] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const load = async (manual: boolean) => {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/intelligence", { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({ action: "weather", incidentId, refresh: manual }) });
        if (!response.ok) throw new Error();
        const view = await response.json() as WeatherView;
        if (!controller.signal.aborted) setResults(current => ({ ...current, [incidentId]: view }));
      } catch {
        if (!controller.signal.aborted) setResults(current => ({ ...current, [incidentId]: current[incidentId]?.weather.current
          ? { ...current[incidentId], weather: { ...current[incidentId].weather, state: "Cached", error: "Connection unavailable." } }
          : { weather: { state: "Unavailable", hourly: [], error: "Connection unavailable. Retry with refresh." } } }));
      } finally { if (!controller.signal.aborted) setRequesting(false); }
    };
    void load(refresh > 0);
    const timer = window.setInterval(() => void load(false), 300_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [incidentId, refresh]);
  const report = results[incidentId]?.weather;
  const risk = results[incidentId]?.risk;
  const current = report?.current;
  return <Panel className="workspace-panel" title={<><CloudRain size={17} /> Weather intelligence</>} subtitle="Open-Meteo forecast models · Operational estimates"
    action={<div className="inline-actions"><Badge tone={report?.state === "Live API" ? "teal" : "amber"}>{report?.state ?? "Checking…"}</Badge>
      <IconButton label="Refresh weather" disabled={requesting} onClick={() => { setRequesting(true); setRefresh(value => value + 1); }}><RefreshCw size={15} /></IconButton></div>}>
    <div className="panel-content">
      {current ? <><div className="weather-grid">
        <div><strong>{current.temperature_2m}°C</strong><small>{conditions(current.weather_code)}</small></div>
        <div><strong>{current.precipitation} mm</strong><small>Precipitation / {current.interval / 60} min</small></div>
        <div><strong>{current.rain} mm</strong><small>Rain / {current.interval / 60} min</small></div>
        <div><strong>{current.wind_speed_10m} km/h</strong><small>Wind · {current.wind_direction_10m}°</small></div>
        <div><strong>{current.relative_humidity_2m}%</strong><small>Relative humidity</small></div>
        <div><Badge tone={risk?.level === "Normal" ? "teal" : "amber"}>{risk?.level ?? "Unassessed"}</Badge><small>Estimated operational risk</small></div>
      </div><p className="muted mt-2">Last successful request {local(report?.fetchedAt)} IST{report?.error ? ` · ${report.error}` : ""}</p>
        {risk && <p>{risk.recommendation}</p>}
        {expanded && <div className="forecast-strip mt-3" role="region" aria-label="24-hour forecast" tabIndex={0}>{report?.hourly.map(hour => <div key={hour.time}>
          <strong>{local(`${hour.time}Z`)}</strong><small>{hour.temperature}°C</small><small>{hour.precipitation} mm · {conditions(hour.code)}</small>
        </div>)}</div>}
      </> : <p className="muted">{report?.error ?? "Fetching current conditions and the 24-hour forecast…"}</p>}
    </div>
  </Panel>;
}
