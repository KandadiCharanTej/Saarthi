"use client";

import { useEffect, useState } from "react";
import { activeTracks, elapsedTime } from "@/lib/tracking";
import { Badge, Button, Field, Panel, Progress, Select } from "@/components/ui/primitives";
import { useOperations } from "@/store/operations";

export function GpsPanel({ expanded = false }: { expanded?: boolean }) {
  const scenario = useOperations(state => state.scenario);
  const change = useOperations(state => state.tracking);
  const [stamp, setStamp] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const running = scenario.tracking?.startedAt !== undefined;
  useEffect(() => {
    const timer = window.setInterval(() => setStamp(Date.now()), running ? 1000 : 5000);
    return () => window.clearInterval(timer);
  }, [running]);
  const active = activeTracks(scenario, stamp);
  async function apply(action: "start" | "pause" | "reset" | "speed", speed?: number) {
    setBusy(true);
    await change(action, speed);
    setStamp(Date.now());
    setBusy(false);
  }
  return <Panel className="workspace-panel" title="Simulated vehicle GPS" action={<Badge tone={running ? "teal" : "muted"}>{running ? "Running" : scenario.tracking ? "Paused" : "Ready"}</Badge>}>
    <div className="panel-content">
      <div className="inline-actions">
        <Button disabled={busy} variant="primary" onClick={() => void apply(running ? "pause" : "start")}>{running ? "Pause movement" : scenario.tracking ? "Resume movement" : "Start movement"}</Button>
        <Button disabled={busy || !scenario.tracking} onClick={() => void apply("reset")}>Reset GPS clock</Button>
        <Field label="Simulation speed"><Select value={scenario.tracking?.speed ?? 30} onChange={event => void apply("speed", Number(event.target.value))}>
          {[1, 10, 30, 60, 120].map(speed => <option key={speed} value={speed}>{speed}×</option>)}
        </Select></Field>
        <span className="muted">Elapsed exercise time · {Math.floor(elapsedTime(scenario, stamp) / 60_000)} min</span>
      </div>
      {expanded && active.size > 0 && <ul className="plain-list mt-3">{[...active].map(([id, gps]) => {
        const order = scenario.orders.find(row => row.vehicleId === id && ["Dispatched", "In transit"].includes(row.status));
        const route = scenario.routes.find(row => row.id === order?.routeId);
        const camp = scenario.camps.find(row => row.id === route?.campId);
        return <li key={id}><div><strong>{id} · {order?.id}</strong> <small>{camp?.name} · {gps.speed.toFixed(0)} km/h simulated · {gps.progress >= 100 ? "Awaiting receipt" : `ETA ${Math.floor(gps.remaining / 60)}m ${gps.remaining % 60}s (exercise time)`}</small>
          <Progress value={gps.progress} label={`${id} progress`} /></div><Badge tone="sky">{gps.progress}%</Badge></li>;
      })}</ul>}
    </div>
  </Panel>;
}
