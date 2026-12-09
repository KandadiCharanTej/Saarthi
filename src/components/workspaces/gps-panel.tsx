"use client";

import { Pause, Play, Radio, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Field, HelpHint, Panel, Progress, Select } from "@/components/ui/primitives";
import { DEFAULT_GPS_SPEED, GPS_SPEED_OPTIONS } from "@/lib/config";
import { activeTracks, elapsedTime, interpolate } from "@/lib/tracking";
import { useOperations } from "@/store/operations";

export function GpsPanel({ expanded = false }: { expanded?: boolean }) {
  const scenario = useOperations(state => state.scenario);
  const change = useOperations(state => state.tracking);
  const reportTelemetry = useOperations(state => state.reportTelemetry);
  const [stamp, setStamp] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const running = scenario.tracking?.startedAt !== undefined;

  useEffect(() => {
    const timer = window.setInterval(() => setStamp(Date.now()), running ? 1000 : 5000);
    return () => window.clearInterval(timer);
  }, [running]);

  const active = activeTracks(scenario, stamp);
  const firstActiveOrder = scenario.orders.find(o => o.vehicleId && o.routeId && ["Dispatched", "In transit"].includes(o.status));

  async function apply(action: "start" | "pause" | "reset" | "speed", speed?: number) {
    setBusy(true);
    await change(action, speed);
    setStamp(Date.now());
    setBusy(false);
  }

  async function sendTelemetryPing() {
    if (!firstActiveOrder?.vehicleId) return;
    const route = scenario.routes.find(r => r.id === firstActiveOrder.routeId);
    if (!route) return;
    setBusy(true);
    const point = interpolate(route.path, 0.5);
    await reportTelemetry(firstActiveOrder.vehicleId, point, "Simulated corridor ping", "Simulated GPS telemetry update");
    setStamp(Date.now());
    setBusy(false);
  }

  return <Panel
    className="workspace-panel"
    title="Simulated GPS Delivery Tracking"
    subtitle="Controls vehicle movement along approved delivery routes (exercise simulation)"
    action={<Badge tone={running ? "teal" : "amber"} dot>{running ? "Simulated GPS Active" : scenario.tracking ? "Simulated GPS Paused" : "Simulated GPS Ready"}</Badge>}
  >
    <div className="panel-content" data-tour="gps-controls">
      <div className="inline-actions" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <div className="inline-actions">
          <Button disabled={busy} variant="primary" onClick={() => void apply(running ? "pause" : "start")}>
            {running ? <><Pause size={14} /> Pause tracking</> : scenario.tracking ? <><Play size={14} /> Resume tracking</> : <><Play size={14} /> Start tracking</>}
          </Button>
          <Button disabled={busy || !scenario.tracking} onClick={() => void apply("reset")}><RotateCcw size={14} /> Reset GPS clock</Button>
          <Field label="Playback speed">
            <Select value={scenario.tracking?.speed ?? DEFAULT_GPS_SPEED} onChange={event => void apply("speed", Number(event.target.value))}>
              {GPS_SPEED_OPTIONS.map(speed => <option key={speed} value={speed}>{speed}× speed</option>)}
            </Select>
          </Field>
          {firstActiveOrder?.vehicleId && (
            <Button disabled={busy} title="Send a validated simulated GPS coordinate update to /api/operations/telemetry" onClick={() => void sendTelemetryPing()}>
              <Radio size={14} /> Send telemetry ping
            </Button>
          )}
        </div>
        <div className="inline-actions">
          <span className="muted" style={{ fontSize: 12.5 }}>Elapsed exercise time: <strong>{Math.floor(elapsedTime(scenario, stamp) / 60_000)} min</strong></span>
          <HelpHint label="About simulated GPS" text="Vehicle coordinates interpolate along the assigned road corridor using the shared scenario clock, or update via validated /api/operations/telemetry pings. No live vehicle telemetry is connected." />
        </div>
      </div>

      {expanded && active.size > 0 && <ul className="plain-list" style={{ marginTop: 12 }}>
        {[...active].map(([id, gps]) => {
          const order = scenario.orders.find(row => row.vehicleId === id && ["Dispatched", "In transit"].includes(row.status));
          const route = scenario.routes.find(row => row.id === order?.routeId);
          const camp = scenario.camps.find(row => row.id === route?.campId);
          return <li key={id}>
            <div style={{ flex: 1 }}>
              <strong>{id} → {camp?.name ?? "Relief camp"} <span className="mono muted">({order?.id})</span></strong>
              <small style={{ display: "block", marginBottom: 4 }}>
                {gps.speed.toFixed(0)} km/h simulated · {gps.progress >= 100 ? "Arrived — ready to confirm delivery" : `ETA ${Math.floor(gps.remaining / 60)}m ${gps.remaining % 60}s (exercise time)`}
              </small>
              <Progress value={gps.progress} label={`${id} delivery progress`} />
            </div>
            <Badge tone="sky">{gps.progress}%</Badge>
          </li>;
        })}
      </ul>}
    </div>
  </Panel>;
}
