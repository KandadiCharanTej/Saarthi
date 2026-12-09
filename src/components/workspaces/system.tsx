"use client";

import { Bell, Check, CloudRain, Database, FlaskConical, GitBranch, Radio, RotateCcw, Workflow } from "lucide-react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Button, DataTable, Detail, Details, Field, Filter, Modal, PageHeader, Panel, SearchBox, Select } from "@/components/ui/primitives";
import { DemandSupplyChart, DistributionPanel, OrderChart, ReadinessPanel } from "@/components/charts/operations-charts";
import { formatDate, formatNumber, formatTime, metrics, percent, resourceTotals } from "@/lib/operations";
import { useOperations } from "@/store/operations";
import { useInterface } from "@/store/interface";
import { alertCategories, priorities } from "@/types/operations";
import { PlanComparison } from "./simulation";
import { contains, SummaryStrip, useWorkspaceFocus } from "./shared";

export function Alerts() {
  const params = useSearchParams();
  const scenario = useOperations(state => state.scenario);
  const markRead = useOperations(state => state.markRead);
  const focus = useWorkspaceFocus("/alerts");
  const [query, setQuery] = useState("");
  const [severityFilter, setSeverity] = useState<string | null>(null);
  const severity = severityFilter ?? params.get("severity") ?? "";
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const unread = scenario.alerts.filter(alert => !alert.read);
  const selected = scenario.alerts.find(entry => entry.id === focus.id);
  const related = selected?.entityId;
  const relatedPath = related && (
    scenario.orders.some(entry => entry.id === related) ? "/operations" :
    scenario.requests.some(entry => entry.id === related) ? "/demand" :
    scenario.suppliers.some(entry => entry.id === related) ? "/suppliers" :
    scenario.vehicles.some(entry => entry.id === related) ? "/fleet" :
    scenario.routes.some(entry => entry.id === related) ? "/routes" :
    scenario.restrictions.some(entry => entry.id === related) ? "/map" :
    scenario.incidents.some(entry => entry.id === related) ? "/disasters" : undefined);
  const shown = scenario.alerts.filter(alert => contains(query, alert.title, alert.detail, alert.category) && (!severity || alert.severity === severity)
    && (!category || alert.category === category) && (!status || (alert.read ? "Read" : "Unread") === status));
  return <>
    <PageHeader title="Alerts & Notifications" description="Review weather warnings, logistics disruptions, and approval requests from the exercise."
      action={<Button onClick={() => markRead()} disabled={!unread.length}><Check size={16} /> Mark all as read</Button>} />
    <SummaryStrip items={[{ label: "Total alerts", value: scenario.alerts.length }, { label: "Unread", value: unread.length },
      { label: "Unread critical", value: unread.filter(alert => alert.severity === "Critical").length },
      { label: "Unread approval requests", value: unread.filter(alert => alert.category === "Approval required").length }]} />
    <Panel title="Operational alert log" subtitle="Seeded exercise alerts and updates from local scenario events">
      <div className="filter-bar"><SearchBox value={query} onChange={setQuery} placeholder="Search operational alerts…" />
        <Filter label="All severities" value={severity} onChange={setSeverity} values={priorities} />
        <Filter label="All categories" value={category} onChange={setCategory} values={alertCategories} />
        <Filter label="All read states" value={status} onChange={setStatus} values={["Unread", "Read"]} /></div>
      <DataTable headers={["Alert", "Category", "Severity", "Received", "Read state", ""]} empty={!shown.length}>
        {shown.map(alert => <tr key={alert.id}><td><button className="record-link" type="button" onClick={() => focus.open(alert.id)}>{alert.title}</button><small>{alert.detail}</small></td>
          <td>{alert.category}</td><td><Badge dot>{alert.severity}</Badge></td><td className="mono">{formatDate(alert.time)}<small>{formatTime(alert.time)} IST</small></td>
          <td><Badge tone={alert.read ? "muted" : "sky"} dot>{alert.read ? "Read" : "Unread"}</Badge></td>
          <td><Button disabled={alert.read} onClick={() => markRead(alert.id)}>Mark read</Button></td></tr>)}
      </DataTable>
    </Panel>
    <Modal open={!!selected} onClose={focus.close} title={selected?.title ?? "Alert"} description={selected?.category} drawer>
      {selected && <div className="dialog-body detail-body"><div className="inline-actions"><Badge dot>{selected.severity}</Badge><Badge tone={selected.read ? "muted" : "sky"}>{selected.read ? "Read" : "Unread"}</Badge></div>
        <p>{selected.detail}</p><Details><Detail label="Received">{formatDate(selected.time)} · {formatTime(selected.time)} IST</Detail>
          <Detail label="Related record">{relatedPath && related ? <Link className="record-link" href={relatedPath} onClick={() => useInterface.getState().select(relatedPath, related)}>{related}</Link> : related ?? "Scenario-wide"}</Detail></Details>
        <div className="dialog-actions"><Button variant="primary" disabled={selected.read} onClick={() => markRead(selected.id)}><Check size={15} /> Mark as read</Button></div>
      </div>}
    </Modal>
  </>;
}

export function Analytics() {
  const scenario = useOperations(state => state.scenario);
  const operationId = useOperations(state => state.preferences.operationId);
  const data = metrics(scenario, operationId);
  const supply = resourceTotals(scenario);
  const closed = data.delivered.map(order => {
    const departed = order.history.find(event => event.title === "Dispatched");
    const arrived = order.history.find(event => event.title === "Delivered");
    const actual = departed && arrived ? Math.round((Date.parse(arrived.time) - Date.parse(departed.time)) / 60_000) : null;
    return { order, actual };
  }).filter(row => row.actual !== null);
  const suppliers = scenario.suppliers.map(supplier => {
    const delivered = data.delivered.filter(order => order.supplierId === supplier.id);
    return { supplier, orders: delivered.length, units: delivered.flatMap(order => order.items).reduce((total, item) => total + item.quantity, 0) };
  }).sort((a, b) => b.units - a.units);
  return <>
    <PageHeader title="Analytics & Impact" description="Measure scenario demand fulfilment, logistics performance, and supplier contributions." action={<Badge tone="amber">Demonstration records</Badge>} />
    <SummaryStrip items={[
      { label: "Demand fulfilment", value: `${data.fulfilment}%`, detail: "Delivered units / requested units" },
      { label: "Fleet utilisation", value: `${percent(data.engaged.length, scenario.vehicles.length)}%`, detail: `${data.engaged.length} engaged vehicles` },
      { label: "Delivery completion", value: `${percent(data.delivered.length, scenario.orders.filter(order => order.status !== "Cancelled").length)}%`, detail: `${data.delivered.length} completed orders` },
      { label: "Inventory utilisation", value: `${percent(supply.reduce((sum, row) => sum + row.reserved, 0), supply.reduce((sum, row) => sum + row.total, 0))}%`, detail: "Reserved units / recorded inventory" },
      { label: "Outstanding critical requests", value: data.critical.length },
    ]} />
    <div className="analytics-grid workspace-panel"><DemandSupplyChart /><OrderChart /><DistributionPanel /><ReadinessPanel /></div>
    <div className="analytics-grid workspace-panel">
      <Panel title="Delivery performance" subtitle="Simulated transit duration between dispatch and delivery">
        <DataTable headers={["Order", "Estimated", "Recorded transit", "Variance"]} empty={!closed.length}>
          {closed.map(({ order, actual }) => <tr key={order.id}><td className="mono">{order.id}</td><td>{order.etaMinutes} min</td><td>{actual} min</td>
            <td>{(actual ?? 0) - order.etaMinutes > 0 ? "+" : ""}{(actual ?? 0) - order.etaMinutes} min</td></tr>)}
        </DataTable>
      </Panel>
      <Panel title="Supplier contribution" subtitle="Orders confirmed delivered, grouped by source warehouse">
        <DataTable headers={["Supplier", "Delivered orders", "Delivered units"]} empty={!suppliers.some(row => row.orders)}>
          {suppliers.filter(row => row.orders).map(row => <tr key={row.supplier.id}><td>{row.supplier.name}</td><td>{row.orders}</td><td>{formatNumber(row.units)}</td></tr>)}
        </DataTable>
      </Panel>
    </div>
    <Panel title="Route plan comparison" subtitle="Fulfilment and fleet utilisation reflect the scenario at the time of replanning">
      <div className="panel-content"><PlanComparison comparison={scenario.comparison} /></div>
    </Panel>
  </>;
}

type IntegrationStatus = { configured: { gemini: boolean }; swarm: { model: string | null }; integrations: { routing: { status: string; lastSuccess?: string } } };
export function Settings() {
  const scenario = useOperations(state => state.scenario);
  const preferences = useOperations(state => state.preferences);
  const update = useOperations(state => state.updatePreferences);
  const notify = useOperations(state => state.notify);
  const reset = useOperations(state => state.resetScenario);
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState<IntegrationStatus>();
  const [weatherHealth, setWeatherHealth] = useState<{ state: string; fetchedAt?: string; error?: string }>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/status", { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error("Status unavailable");
      return response.json() as Promise<IntegrationStatus>;
    }).then(setStatus).catch(() => { if (!controller.signal.aborted) setError(true); });
    void fetch(`/api/intelligence?incidentId=${encodeURIComponent(preferences.operationId)}`, { signal: controller.signal }).then(response => response.json())
      .then(data => setWeatherHealth(data.weather)).catch(() => { if (!controller.signal.aborted) setWeatherHealth({ state: "Unavailable" }); });
    return () => controller.abort();
  }, [preferences.operationId]);
  const gemini = [...scenario.executions].reverse().find(row => row.source === "provider" && row.completedAt);
  const integrations = [
    { name: "OpenStreetMap / Stadia Maps", note: "Basemap tiles over HTTPS", icon: Radio, state: "External basemap" },
    { name: "Gemini", note: gemini ? `${gemini.model ?? "Gemini"} · last generation ${formatTime(gemini.completedAt!)} IST` : status?.swarm.model ?? "Configure GEMINI_API_KEY to enable contextual analysis.", icon: Workflow,
      state: gemini ? "Connected" : status?.configured.gemini ? "Configured" : "Deterministic fallback" },
    { name: "Open-Meteo", note: weatherHealth?.error ?? (weatherHealth?.fetchedAt ? `Last successful request ${formatTime(weatherHealth.fetchedAt)} IST` : "Forecast models and operational estimates"), icon: CloudRain, state: weatherHealth?.state ?? "Checking…" },
    { name: "OSRM", note: status?.integrations.routing.lastSuccess ? `Last route calculation ${formatTime(status.integrations.routing.lastSuccess)} IST` : "External road geometry with simulated network fallback", icon: GitBranch, state: status?.integrations.routing.status ?? "Checking…" },
    { name: "Scenario storage", note: "Transactional SQLite with shared revisions", icon: Database, state: "Persistent" },
    { name: "Event system", note: "Shared notifications and audit entries", icon: Bell, state: "Connected" },
    { name: "GPS simulation", note: "Interpolation from the shared scenario clock", icon: Radio, state: scenario.tracking?.startedAt !== undefined ? "Running" : "Ready" },
  ];
  return <>
    <PageHeader title="Settings" description="Configure the operations workspace and inspect data sources and integration readiness." />
    <div className="analytics-grid">
      <div className="workspace-stack">
        <Panel title="Operation preferences"><div className="panel-content settings-content">
          <Field label="Active operation"><Select value={preferences.operationId} onChange={event => { update({ operationId: event.target.value }); notify("Active operation updated"); }}>
            {scenario.incidents.map(incident => <option key={incident.id} value={incident.id}>{incident.name}</option>)}
          </Select></Field>
          <div className="setting-row"><span><strong>Display density</strong><small>Use tighter spacing in operational tables.</small></span><label className="toggle"><input aria-label="Compact table density" type="checkbox" checked={preferences.compact} onChange={event => update({ compact: event.target.checked })} /><i /></label></div>
          <div className="setting-row"><span><strong>Command bar notifications</strong><small>Display unread and critical alert indicators.</small></span><label className="toggle"><input aria-label="Command bar notifications" type="checkbox" checked={preferences.notifications} onChange={event => update({ notifications: event.target.checked })} /><i /></label></div>
        </div></Panel>
        <Panel title="Demonstration mode" action={<Badge tone="amber"><FlaskConical size={13} /> Enabled</Badge>}><div className="panel-content settings-content">
          <p>SafeReach is a fictional Hyderabad exercise. Resetting restores the original records for all connected operator sessions.</p>
          <Button variant="danger" onClick={() => setConfirm(true)}><RotateCcw size={15} /> Reset demonstration data</Button>
        </div></Panel>
      </div>
      <Panel title="Data sources & integrations" subtitle={error ? "Integration status is currently unavailable." : !status ? "Checking server configuration…" : "Server-only configuration. Demo services remain active."}>
        <div className="integration-list">{integrations.map(entry => <div key={entry.name}><entry.icon size={18} /><span><strong>{entry.name}</strong><small>{entry.note}</small></span>
          <Badge tone={entry.state === "Simulated" || entry.state === "Demo provider" ? "amber" : "teal"}>{entry.state}</Badge></div>)}</div>
      </Panel>
    </div>
    <Modal open={confirm} onClose={() => setConfirm(false)} title="Reset demonstration data?" description="This removes shared exercise changes and restores the original SafeReach records.">
      <div className="dialog-body dialog-actions"><Button onClick={() => setConfirm(false)}>Cancel</Button><Button variant="danger" onClick={() => { reset(); setConfirm(false); }}>Reset demonstration data</Button></div>
    </Modal>
  </>;
}
