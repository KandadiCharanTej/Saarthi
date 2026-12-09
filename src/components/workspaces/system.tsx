"use client";

import { Check, CloudRain, Database, FlaskConical, GitBranch, Radio, RotateCcw, Workflow } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { DemandSupplyChart, DistributionPanel, OrderChart, ReadinessPanel } from "@/components/charts/operations-charts";
import { Badge, Button, ConfirmDialog, DataTable, Detail, Details, Field, Filter, Modal, PageHeader, Panel, SearchBox, Select, TabBar } from "@/components/ui/primitives";
import { formatDate, formatNumber, formatTime, metrics, percent, resourceTotals } from "@/lib/operations";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { alertCategories, priorities } from "@/types/operations";
import { PlanComparison } from "./simulation";
import { contains, SummaryStrip, Timeline, useWorkspaceFocus } from "./shared";

export function Alerts() {
  const params = useSearchParams();
  const scenario = useOperations(state => state.scenario);
  const markRead = useOperations(state => state.markRead);
  const focus = useWorkspaceFocus("/reports");
  const legacyFocus = useWorkspaceFocus("/alerts");
  const focusedId = focus.id ?? legacyFocus.id;

  const [query, setQuery] = useState("");
  const [severityFilter, setSeverity] = useState<string | null>(null);
  const severity = severityFilter ?? params.get("severity") ?? "";
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const unread = scenario.alerts.filter(alert => !alert.read);
  const selected = scenario.alerts.find(entry => entry.id === focusedId);
  const related = selected?.entityId;
  const relatedPath = related && (
    scenario.orders.some(entry => entry.id === related) ? "/plans" :
    scenario.requests.some(entry => entry.id === related) ? "/requests" :
    scenario.suppliers.some(entry => entry.id === related) ? "/suppliers" :
    scenario.vehicles.some(entry => entry.id === related) ? "/fleet" :
    scenario.routes.some(entry => entry.id === related) ? "/routes" :
    scenario.restrictions.some(entry => entry.id === related) ? "/routes" :
    scenario.incidents.some(entry => entry.id === related) ? "/emergencies" : undefined);

  const shown = scenario.alerts.filter(alert =>
    contains(query, alert.title, alert.detail, alert.category)
    && (!severity || alert.severity === severity)
    && (!category || alert.category === category)
    && (!status || (alert.read ? "Read" : "Unread") === status));

  function closeModal() {
    focus.close();
    legacyFocus.close();
  }

  return <>
    <SummaryStrip items={[
      { label: "Total alerts", value: scenario.alerts.length },
      { label: "Unread alerts", value: unread.length },
      { label: "Unread critical", value: unread.filter(alert => alert.severity === "Critical").length },
      { label: "Pending approvals", value: unread.filter(alert => alert.category === "Approval required").length },
    ]} />
    <Panel title="Operational Alert Log" subtitle="Weather warnings, supply gaps, road closures, and human approval notices"
      action={<Button onClick={() => void markRead()} disabled={!unread.length}><Check size={15} /> Mark all as read</Button>}>
      <div className="filter-bar">
        <SearchBox value={query} onChange={setQuery} placeholder="Search alerts…" />
        <Filter label="All severities" value={severity} onChange={setSeverity} values={priorities} />
        <Filter label="All categories" value={category} onChange={setCategory} values={alertCategories} />
        <Filter label="All read states" value={status} onChange={setStatus} values={["Unread", "Read"]} />
      </div>
      <DataTable headers={["Alert", "Category", "Severity", "Received", "State", ""]} empty={!shown.length}>
        {shown.map(alert => <tr key={alert.id}>
          <td><button className="record-link" type="button" onClick={() => focus.open(alert.id)}>{alert.title}</button><small>{alert.detail}</small></td>
          <td>{alert.category}</td>
          <td><Badge dot>{alert.severity}</Badge></td>
          <td className="mono">{formatDate(alert.time)}<small>{formatTime(alert.time)} IST</small></td>
          <td><Badge tone={alert.read ? "muted" : "sky"} dot>{alert.read ? "Read" : "Unread"}</Badge></td>
          <td><Button disabled={alert.read} onClick={() => void markRead(alert.id)}>Mark read</Button></td>
        </tr>)}
      </DataTable>
    </Panel>
    <Modal open={!!selected} onClose={closeModal} title={selected?.title ?? "Alert"} description={selected?.category} drawer>
      {selected && <div className="dialog-body detail-body">
        <div className="inline-actions"><Badge dot>{selected.severity}</Badge><Badge tone={selected.read ? "muted" : "sky"}>{selected.read ? "Read" : "Unread"}</Badge></div>
        <p>{selected.detail}</p>
        <Details>
          <Detail label="Received">{formatDate(selected.time)} · {formatTime(selected.time)} IST</Detail>
          <Detail label="Related record">{relatedPath && related ? <Link className="record-link" href={relatedPath} onClick={() => { closeModal(); useInterface.getState().select(relatedPath, related); }}>{related}</Link> : related ?? "Operation-wide"}</Detail>
        </Details>
        <div className="dialog-actions"><Button variant="primary" disabled={selected.read} onClick={() => void markRead(selected.id)}><Check size={15} /> Mark as read</Button></div>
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
    <SummaryStrip items={[
      { label: "Demand fulfilment", value: `${data.fulfilment}%`, detail: "Delivered vs. requested" },
      { label: "Fleet utilisation", value: `${percent(data.engaged.length, scenario.vehicles.length)}%`, detail: `${data.engaged.length} active vehicles` },
      { label: "Orders delivered", value: `${percent(data.delivered.length, scenario.orders.filter(order => order.status !== "Cancelled").length)}%`, detail: `${data.delivered.length} completed` },
      { label: "Stock reserved", value: `${percent(supply.reduce((sum, row) => sum + row.reserved, 0), supply.reduce((sum, row) => sum + row.total, 0))}%`, detail: "Reserved of total inventory" },
    ]} />
    <div className="analytics-grid workspace-panel"><DemandSupplyChart /><OrderChart /><DistributionPanel /><ReadinessPanel /></div>
    <div className="analytics-grid workspace-panel">
      <Panel title="Delivery Duration Performance" subtitle="Simulated transit duration between dispatch and confirmation">
        <DataTable headers={["Order", "Estimated", "Recorded transit", "Variance"]} empty={!closed.length}>
          {closed.map(({ order, actual }) => <tr key={order.id}><td className="mono">{order.id}</td><td>{order.etaMinutes} min</td><td>{actual} min</td>
            <td>{(actual ?? 0) - order.etaMinutes > 0 ? "+" : ""}{(actual ?? 0) - order.etaMinutes} min</td></tr>)}
        </DataTable>
      </Panel>
      <Panel title="Supplier Contributions" subtitle="Confirmed deliveries grouped by supplying warehouse">
        <DataTable headers={["Supplier", "Delivered orders", "Delivered units"]} empty={!suppliers.some(row => row.orders)}>
          {suppliers.filter(row => row.orders).map(row => <tr key={row.supplier.id}><td>{row.supplier.name}</td><td>{row.orders}</td><td>{formatNumber(row.units)}</td></tr>)}
        </DataTable>
      </Panel>
    </div>
    <Panel title="Replanning Route Comparison" subtitle="Before-and-after impact of the latest simulated disruption">
      <div className="panel-content"><PlanComparison comparison={scenario.comparison} /></div>
    </Panel>
  </>;
}

export function ReportsAndActivity() {
  const params = useSearchParams();
  const scenario = useOperations(state => state.scenario);
  const initialTab = params.get("tab") === "alerts" ? "Alerts" : "Reports";
  const [tab, setTab] = useState<"Reports" | "Alerts" | "Activity Log">(initialTab);

  return <>
    <PageHeader
      title="Reports & Activity"
      description="Inspect fulfilment analytics, operational alerts, and the chronological audit trail."
      action={<TabBar<"Reports" | "Alerts" | "Activity Log"> label="Reports and activity view" values={["Reports", "Alerts", "Activity Log"]} value={tab} onChange={setTab} />}
    />
    {tab === "Reports" && <Analytics />}
    {tab === "Alerts" && <Alerts />}
    {tab === "Activity Log" && (
      <Panel title="Chronological Activity Log" subtitle="Every recorded emergency update, AI action, operator approval, and simulation event">
        <div className="panel-content"><Timeline events={scenario.events.slice(0, 40)} /></div>
      </Panel>
    )}
  </>;
}

export function AlertsPage() {
  return <>
    <PageHeader title="Alerts & Notifications" description="Operational alerts, warnings, and approval notices." />
    <Alerts />
  </>;
}

export function AnalyticsPage() {
  return <>
    <PageHeader title="Analytics & Reports" description="Demand fulfilment, delivery performance, and supplier contribution reports." />
    <Analytics />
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
  const [busyReset, setBusyReset] = useState(false);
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
    { name: "Gemini AI", note: gemini ? `${gemini.model ?? "Gemini"} · last run ${formatTime(gemini.completedAt!)} IST` : status?.swarm.model ?? "Set GEMINI_API_KEY on the server to enable Gemini analysis.", icon: Workflow, state: gemini ? "Connected" : status?.configured.gemini ? "Configured" : "Deterministic fallback" },
    { name: "Open-Meteo Weather", note: weatherHealth?.error ?? (weatherHealth?.fetchedAt ? `Last updated ${formatTime(weatherHealth.fetchedAt)} IST` : "Live forecast models with cached fallback"), icon: CloudRain, state: weatherHealth?.state ?? "Checking…" },
    { name: "OSRM Road Routing", note: status?.integrations.routing.lastSuccess ? `Last route calculated ${formatTime(status.integrations.routing.lastSuccess)} IST` : "OpenStreetMap road geometry with simulated network fallback", icon: GitBranch, state: status?.integrations.routing.status ?? "Checking…" },
    { name: "OpenStreetMap / Stadia Basemap", note: "Interactive geographic map tiles over HTTPS", icon: Radio, state: "Live basemap" },
    { name: "SQLite Operational Storage", note: "Transactional scenario persistence and audit log", icon: Database, state: "Persistent" },
    { name: "Simulated GPS Clock", note: "Interpolates vehicle movement along assigned corridors", icon: Radio, state: scenario.tracking?.startedAt !== undefined ? "Running" : "Ready" },
  ];

  return <>
    <PageHeader title="Settings" description="Choose the active emergency, customize display preferences, inspect live vs. simulated integrations, or reset the demo." />
    <div className="analytics-grid">
      <div className="workspace-stack">
        <Panel title="Workspace Preferences">
          <div className="panel-content settings-content">
            <Field label="Active emergency operation">
              <Select value={preferences.operationId} onChange={event => { update({ operationId: event.target.value }); notify("Active emergency updated"); }}>
                {scenario.incidents.map(incident => <option key={incident.id} value={incident.id}>{incident.name}</option>)}
              </Select>
            </Field>
            <div className="setting-row">
              <span><strong>Compact tables</strong><small>Reduce row spacing in logistics tables.</small></span>
              <label className="toggle"><input aria-label="Compact table density" type="checkbox" checked={preferences.compact} onChange={event => update({ compact: event.target.checked })} /><i /></label>
            </div>
            <div className="setting-row">
              <span><strong>Top bar notifications</strong><small>Show unread alert badges in the top header.</small></span>
              <label className="toggle"><input aria-label="Top bar notifications" type="checkbox" checked={preferences.notifications} onChange={event => update({ notifications: event.target.checked })} /><i /></label>
            </div>
          </div>
        </Panel>

        <Panel title="Reset Demonstration Scenario" action={<Badge tone="amber"><FlaskConical size={12} /> Demo Mode</Badge>}>
          <div className="panel-content settings-content">
            <p className="text-secondary" style={{ margin: 0 }}>SafeReach uses a fictional Hyderabad flood scenario. Resetting restores all initial camps, requests, stock, vehicles, routes, and orders.</p>
            <Button variant="danger" onClick={() => setConfirm(true)}><RotateCcw size={15} /> Reset Demo</Button>
          </div>
        </Panel>
      </div>

      <Panel title="Live Integrations & Simulation Status" subtitle={error ? "Server status could not be loaded." : !status ? "Checking server configuration…" : "Clear distinction between live external services and simulated exercise data"}>
        <div className="integration-list">{integrations.map(entry => <div key={entry.name}>
          <entry.icon size={18} />
          <span><strong>{entry.name}</strong><small>{entry.note}</small></span>
          <Badge tone={["Deterministic fallback", "Ready", "Unavailable"].includes(entry.state) ? "amber" : "teal"}>{entry.state}</Badge>
        </div>)}</div>
      </Panel>
    </div>

    <ConfirmDialog
      open={confirm}
      onClose={() => setConfirm(false)}
      title="Reset demonstration scenario?"
      description="Restore the demonstration to its initial state."
      consequence="All newly added emergencies, requests, approved orders, GPS progress, and simulated road closures in this session will be replaced by the original SafeReach seed."
      confirmLabel="Reset Demo"
      variant="danger"
      busy={busyReset}
      onConfirm={async () => {
        setBusyReset(true);
        await reset();
        setBusyReset(false);
        setConfirm(false);
      }}
    />
  </>;
}
