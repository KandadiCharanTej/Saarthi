"use client";

import { Activity, ArrowDownToLine, ArrowUpRight, Boxes, CircleAlert, Clock3, Crosshair, FlaskConical, ListChecks, MapPin, PackageCheck, Plus, Radio, Route, Truck, UsersRound, Workflow } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { agents, operationName } from "@/data/scenario";
import { formatDate, formatNumber, formatTime, metrics } from "@/lib/operations";
import { useOperations } from "@/store/operations";
import { useInterface } from "@/store/interface";
import { Badge, Button, PageHeader, Panel, Progress } from "@/components/ui/primitives";
import { OperationsMap } from "@/components/maps/operations-map";
import { WeatherPanel } from "@/components/workspaces/weather-panel";
import { GuidedDemo } from "@/components/workspaces/guided-demo";
import { DemandSupplyChart, DistributionPanel, OrderChart, ReadinessPanel } from "@/components/charts/operations-charts";

function SwarmBrief() {
  const scenario = useOperations(state => state.scenario);
  const pending = scenario.orders.filter(order => order.status === "Pending approval");
  const updates = [...scenario.executions].reverse().slice(0, 3);
  const event = scenario.events[0];
  return <Panel className="swarm-brief" title={<><span className="panel-icon violet"><Workflow size={16} /></span> AI Intelligence</>}
    action={<Badge tone="sky" dot>{scenario.workflows?.filter(entry => entry.stages).at(-1)?.status ?? "Idle"}</Badge>}>
    <div className="brief-body">
      <div className="brief-state"><span><span className="status-dot" /> {agents.length} specialist agents</span><small>DEMO ACTIVITY</small></div>
      <div className="agent-lines">{updates.map(entry => <div className="agent-line" key={entry.id}>
        <i className={entry.status === "Needs review" ? "amber" : ""} />
        <div><strong>{agents.find(agent => agent.id === entry.agentId)?.name}</strong><p>{entry.decision}</p></div>
        <time>{formatTime(entry.time)}</time>
      </div>)}</div>
      {event && <div className="brief-event"><Activity size={14} /><span title={event.detail}>{event.title}</span><time>{formatTime(event.time)}</time></div>}
      <Link href="/operations?status=Pending%20approval" className="approval-highlight"><CircleAlert size={16} /><span><strong>{pending.length} pending approvals</strong><small>Review the relief order queue</small></span><ArrowUpRight size={16} /></Link>
      <Link href="/swarm" className="brief-link">Open AI Swarm Centre <ArrowUpRight size={14} /></Link>
    </div>
  </Panel>;
}

export function CommandCentre() {
  const scenario = useOperations(state => state.scenario);
  const operationId = useOperations(state => state.preferences.operationId);
  const edit = useInterface(state => state.edit);
  const showSimulation = useInterface(state => state.showSimulation);
  const select = useInterface(state => state.select);
  const router = useRouter();
  const incident = scenario.incidents.find(entry => entry.id === operationId) ?? scenario.incidents[0];
  const data = metrics(scenario, incident.id);
  const rows = [
    { label: "Active incidents", value: data.active.length, note: `${data.active.filter(entry => entry.severity === "Critical").length} critical severity`, icon: Activity, color: "red", path: "/disasters" },
    { label: "People requiring assistance", value: data.population, note: `${incident.regionIds.length} affected regions`, icon: UsersRound, color: "sky", path: "/disasters" },
    { label: "Critical relief requests", value: data.critical.length, note: `${scenario.requests.length} total relief requests`, icon: CircleAlert, color: "amber", path: "/demand?priority=Critical" },
    { label: "Available supply inventory", value: data.inventory, note: "Unreserved units · 7 categories", icon: Boxes, color: "teal", path: "/suppliers" },
    { label: "Active delivery vehicles", value: data.vehicles.length, note: `of ${scenario.vehicles.length} registered vehicles`, icon: Truck, color: "sky", path: "/fleet" },
    { label: "Deliveries in progress", value: data.transit.length, note: "Dispatched or in transit", icon: Route, color: "violet", path: "/operations" },
    { label: "Completed deliveries", value: data.delivered.length, note: "Confirmed at destination", icon: PackageCheck, color: "teal", path: "/operations?status=Delivered" },
    { label: "Demand fulfilment", value: data.fulfilment, note: "Delivered units / requested units", icon: ListChecks, color: "sky", path: "/analytics", percent: true },
  ];
  return <div className="command-page">
    <PageHeader title="Emergency Command Centre" description="Operational overview of the Hyderabad relief response." action={<>
      <GuidedDemo />
      <Button onClick={() => showSimulation(true)}><FlaskConical size={16} /> Crisis Simulation</Button>
      <Button variant="primary" onClick={() => edit({ kind: "incident" })}><Plus size={17} /> Create Emergency</Button>
    </>} />
    <section className="operation-banner" aria-label="Active emergency">
      <div className="operation-decoration" aria-hidden="true"><div /><div /><div /><Crosshair size={100} strokeWidth={0.65} /></div>
      <div className="operation-banner-main"><span className="operation-beacon"><Radio size={25} strokeWidth={1.6} /></span><div>
        <div className="operation-kicker"><span className="status-dot" /> ACTIVE OPERATION <span className="operation-code mono">{incident.id}</span></div>
        <h2>{incident.name}{incident.id === "INC-2401" && <span> — {operationName}</span>}</h2>
        <div className="operation-meta"><span><MapPin size={14} /> {incident.regionIds.length} affected regions</span><span><Clock3 size={14} /> Updated {formatDate(incident.updated)}, {formatTime(incident.updated)} IST</span><Badge dot>{incident.status}</Badge></div>
      </div></div>
      <div className="banner-end"><Badge dot>{incident.severity}</Badge><button type="button" className="text-button" onClick={() => { select("/disasters", incident.id); router.push("/disasters"); }}>View incident <ArrowUpRight size={14} /></button></div>
    </section>
    <section className="metric-section" aria-label="Operational metrics">
      <div className="section-label"><h2>Operational Snapshot</h2><span><i className="status-dot" /> Shared scenario data</span></div>
      <div className="metrics-grid">{rows.map(({ label, value, note, icon: Icon, color, path, percent }) =>
        <Link href={path} key={label} className="metric-card">
          <div className={`metric-icon ${color}`}><Icon size={18} strokeWidth={1.8} /></div>
          <div className="metric-copy"><span>{label}</span><strong>{formatNumber(value)}{percent ? "%" : ""}</strong><small>{note}</small></div>
          <ArrowUpRight className="metric-arrow" size={14} />
          {percent && <Progress value={value} label={label} />}
        </Link>)}</div>
    </section>
    <div className="command-grid">
      <Panel className="map-panel" title={<><span className="panel-icon sky"><Crosshair size={16} /></span> Operational Map</>} subtitle="Hyderabad metropolitan response area"
        action={<Link className="button button-secondary panel-action" href="/map"><MapPin size={15} /> Open map <ArrowUpRight size={13} /></Link>}>
        <OperationsMap />
      </Panel>
      <SwarmBrief />
    </div>
    <section className="quick-section" aria-labelledby="quick-actions">
      <h2 id="quick-actions">Quick Actions</h2>
      <div className="quick-actions">
        <Button onClick={() => edit({ kind: "request" })}><ListChecks size={17} /> Add relief request</Button>
        <Button onClick={() => edit({ kind: "supplier" })}><Boxes size={17} /> Register supplier</Button>
        <Button onClick={() => edit({ kind: "vehicle" })}><Truck size={17} /> Register vehicle</Button>
        <Button onClick={() => edit({ kind: "order" })}><ArrowDownToLine size={17} /> Draft relief order</Button>
        <Link href="/map" className="button button-secondary"><MapPin size={17} /> Open operations map</Link>
      </div>
    </section>
    <WeatherPanel />
    <div className="analytics-grid"><DemandSupplyChart /><OrderChart /><DistributionPanel /><ReadinessPanel /></div>
  </div>;
}
