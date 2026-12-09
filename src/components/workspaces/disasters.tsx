"use client";

import { CheckCircle2, CloudRain, Crosshair, ListChecks, MapPin, Pencil, Plus, Radio, Truck, UsersRound, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, DataTable, Detail, Details, Empty, Filter, HelpHint, Modal, PageHeader, Panel, SearchBox, TabBar, WorkflowStepper } from "@/components/ui/primitives";
import { formatDate, formatNumber, formatTime, getResource, orderContext, requestProgress } from "@/lib/operations";
import { getOperationWorkflow } from "@/lib/workflow-stage";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { incidentTypes, priorities } from "@/types/operations";
import { contains, SummaryStrip, Timeline, useWorkspaceFocus } from "./shared";
import { WeatherPanel } from "./weather-panel";

type EmergencyTab = "Situation" | "Requirements" | "Response Plan" | "Deliveries" | "Activity";

export function Disasters() {
  const scenario = useOperations(state => state.scenario);
  const preferences = useOperations(state => state.preferences);
  const update = useOperations(state => state.updatePreferences);
  const notify = useOperations(state => state.notify);
  const runSwarm = useOperations(state => state.runSwarm);
  const edit = useInterface(state => state.edit);
  const select = useInterface(state => state.select);
  const router = useRouter();
  const focus = useWorkspaceFocus("/emergencies");
  const legacyFocus = useWorkspaceFocus("/disasters");
  const focusedId = focus.id ?? legacyFocus.id;

  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [severity, setSeverity] = useState("");
  const [tab, setTab] = useState<EmergencyTab>("Situation");
  const [planning, setPlanning] = useState(false);

  const selected = scenario.incidents.find(entry => entry.id === (focusedId ?? preferences.operationId)) ?? scenario.incidents[0];
  const drawerIncident = scenario.incidents.find(entry => entry.id === focusedId);

  const shown = scenario.incidents.filter(entry =>
    contains(query, entry.name, entry.id, entry.risk, ...scenario.regions.filter(region => entry.regionIds.includes(region.id)).map(region => region.name))
    && (!type || type === entry.type)
    && (!severity || severity === entry.severity));

  const active = scenario.incidents.filter(incident => !["Closed", "Contained"].includes(incident.status));
  const selectedWorkflow = selected ? getOperationWorkflow(scenario, selected.id) : undefined;
  const selectedRegions = scenario.regions.filter(region => selected?.regionIds.includes(region.id));
  const selectedCamps = scenario.camps.filter(camp => selected?.regionIds.includes(camp.regionId));
  const selectedRequests = scenario.requests.filter(req => req.incidentId === selected?.id);
  const selectedRequestIds = new Set(selectedRequests.map(req => req.id));
  const selectedOrders = scenario.orders.filter(order => selectedRequestIds.has(order.requestId));
  const selectedDeliveries = selectedOrders.filter(order => ["Dispatched", "In transit", "Delayed", "Replanning required", "Blocked", "Delivered"].includes(order.status));
  const selectedTimeline = scenario.events.filter(event => event.entityId === selected?.id || selectedOrders.some(o => o.id === event.entityId));

  function openIncident(id: string) {
    update({ operationId: id });
    focus.open(id);
  }

  function closeModal() {
    focus.close();
    legacyFocus.close();
  }

  return <>
    <PageHeader
      title="Active Emergencies"
      description="Manage emergency incidents, affected areas, relief requirements, and end-to-end response execution from one place."
      action={<>
        <Button onClick={() => edit({ kind: "region" })}><Plus size={15} /> Add affected area</Button>
        <Button variant="primary" title="Create a new emergency incident with location, severity, and affected areas" onClick={() => edit({ kind: "incident" })}><Plus size={15} /> Create New Emergency</Button>
      </>}
    />

    <SummaryStrip items={[
      { label: "Active emergencies", value: active.length, detail: `${active.filter(e => e.severity === "Critical").length} critical severity` },
      { label: "Affected areas", value: new Set(active.flatMap(e => e.regionIds)).size, detail: `${scenario.camps.length} relief camps` },
      { label: "Selected operation stage", value: selectedWorkflow ? `Stage ${selectedWorkflow.currentStage.number}` : "—", detail: selectedWorkflow?.currentStage.label },
      { label: "People requiring help", value: formatNumber(selected?.population ?? 0), detail: selected?.name },
    ]} />

    <Panel title="Emergency Incidents" subtitle="Select any emergency to manage its situation, requirements, response plan, and deliveries" className="workspace-panel">
      <div className="filter-bar">
        <SearchBox value={query} onChange={setQuery} placeholder="Search emergency or neighbourhood…" />
        <Filter label="All emergency types" value={type} onChange={setType} values={incidentTypes} />
        <Filter label="All severities" value={severity} onChange={setSeverity} values={priorities} />
      </div>
      <div className="incident-grid" data-tour="incident-register">
        {shown.map(entry => {
          const wf = getOperationWorkflow(scenario, entry.id);
          const isCurrent = entry.id === selected?.id;
          return <article key={entry.id} className={`incident-card ${isCurrent ? "is-active" : ""}`}>
            <div className="incident-card-top">
              <div className="inline-actions">
                <span className="metric-icon red"><CloudRain size={18} /></span>
                <Badge dot>{entry.severity}</Badge>
              </div>
              <Badge tone="sky">Stage {wf.currentStage.number}: {wf.currentStage.label}</Badge>
            </div>
            <span className="mono eyebrow">{entry.id} · {entry.type}</span>
            <h3>{entry.name}</h3>
            <p>{entry.risk || "No risk indicators recorded."}</p>
            <div className="incident-meta">
              <span><UsersRound size={14} /> {formatNumber(entry.population)} affected</span>
              <span><MapPin size={14} /> {entry.regionIds.length} {entry.regionIds.length === 1 ? "area" : "areas"}</span>
              <span><ListChecks size={14} /> {wf.stats.openRequests} open requests</span>
              <span><Truck size={14} /> {wf.stats.inTransit} in transit</span>
            </div>
            <div className="incident-card-bottom">
              <Badge dot>{entry.status}</Badge>
              <div className="inline-actions">
                {preferences.operationId !== entry.id && (
                  <Button variant="ghost" onClick={() => { update({ operationId: entry.id }); notify(`Active emergency switched to ${entry.name}`); }}>
                    Set active
                  </Button>
                )}
                <Button variant={isCurrent ? "primary" : "secondary"} onClick={() => openIncident(entry.id)}>
                  {isCurrent ? "Manage" : "Open workspace"}
                </Button>
              </div>
            </div>
          </article>;
        })}
      </div>
      {!shown.length && <Empty />}
    </Panel>

    {selected && selectedWorkflow && (
      <Panel
        className="workspace-panel"
        title={<><Radio size={17} /> {selected.name} <Badge dot>{selected.status}</Badge></>}
        subtitle={`Focused emergency workspace · ${selectedRegions.map(r => r.name).join(", ") || "No regions linked"}`}
        action={<div className="inline-actions">
          <TabBar<EmergencyTab>
            label="Emergency management tabs"
            values={["Situation", "Requirements", "Response Plan", "Deliveries", "Activity"]}
            value={tab}
            onChange={setTab}
          />
        </div>}
      >
        <div className="panel-content workspace-stack">
          <WorkflowStepper stages={selectedWorkflow.stages} title={`Workflow progress for ${selected.name}`} activeHint={selectedWorkflow.nextAction.explanation} />

          {tab === "Situation" && <>
            <Details>
              <Detail label="Emergency type">{selected.type}</Detail>
              <Detail label="Severity & status">{selected.severity} · {selected.status}</Detail>
              <Detail label="Estimated affected population">{formatNumber(selected.population)} people</Detail>
              <Detail label="Last updated">{formatDate(selected.updated)} · {formatTime(selected.updated)} IST</Detail>
              <Detail label="Affected areas">{selectedRegions.map(r => `${r.name} (${r.severity})`).join(", ") || "None linked"}</Detail>
              <Detail label="Weather outlook">{selected.weather || "No bulletin recorded"}</Detail>
              <Detail label="Key risks">{selected.risk || "None recorded"}</Detail>
              <Detail label="Infrastructure impact">{selected.infrastructure || "None recorded"}</Detail>
            </Details>
            <div className="notice">
              <Radio size={17} />
              <div>
                <strong>Recommended next step: {selectedWorkflow.nextAction.label}</strong>
                <p>{selected.recommendation || selectedWorkflow.nextAction.explanation}</p>
              </div>
            </div>
            <section>
              <div className="inline-actions" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                <h3 style={{ margin: 0 }}>Affected relief camps ({selectedCamps.length})</h3>
                <Button disabled={!selected.regionIds.length} onClick={() => edit({ kind: "camp", incidentId: selected.id })}><Plus size={14} /> Add relief camp</Button>
              </div>
              {selectedCamps.length ? <DataTable headers={["Camp", "Area", "Occupancy / capacity", "Access", ""]}>
                {selectedCamps.map(camp => <tr key={camp.id}>
                  <td><strong>{camp.name}</strong><small className="mono">{camp.id}</small></td>
                  <td>{scenario.regions.find(r => r.id === camp.regionId)?.name}</td>
                  <td>{formatNumber(camp.occupancy ?? 0)} / {formatNumber(camp.capacity)}</td>
                  <td><Badge>{camp.access ?? "Open"}</Badge></td>
                  <td><Button onClick={() => edit({ kind: "camp", id: camp.id })}>Edit camp</Button></td>
                </tr>)}
              </DataTable> : <p className="muted">No relief camps linked to this emergency yet.</p>}
            </section>
            <div className="inline-actions">
              <Button onClick={() => edit({ kind: "incident", id: selected.id })}><Pencil size={15} /> Edit emergency details</Button>
              <Button variant="primary" disabled={planning} onClick={async () => {
                setPlanning(true);
                await runSwarm(selected.id);
                setPlanning(false);
                router.push("/ai");
              }}><Zap size={15} /> {planning ? "Starting AI…" : "Generate AI Response Plan"}</Button>
              <HelpHint text="Runs the 7 AI specialists against this emergency's open requirements, stock, fleet, and road restrictions." />
            </div>
          </>}

          {tab === "Requirements" && <>
            <div className="inline-actions" style={{ justifyContent: "space-between" }}>
              <p className="muted" style={{ margin: 0 }}>Essential supplies needed by relief camps in this emergency.</p>
              <div className="inline-actions">
                <Button variant="primary" onClick={() => edit({ kind: "request" })}><Plus size={15} /> Add relief request</Button>
                <Link href="/requests" className="button button-secondary">Open Relief Requests</Link>
              </div>
            </div>
            <DataTable headers={["Request", "Relief camp", "Needed supplies", "Progress", "Priority", ""]} empty={!selectedRequests.length}>
              {selectedRequests.map(req => {
                const camp = scenario.camps.find(c => c.id === req.campId);
                const prog = requestProgress(scenario, req.id);
                return <tr key={req.id}>
                  <td className="mono">{req.id}</td>
                  <td><strong>{camp?.name ?? req.campId}</strong></td>
                  <td>{req.items.map(item => {
                    const res = getResource(item.resource);
                    return <small className="resource-cell" key={item.resource}>{res.name}: {formatNumber(item.quantity)} {res.unit}</small>;
                  })}</td>
                  <td>{formatNumber(prog.delivered)} delivered · {formatNumber(prog.reserved)} allocated · {formatNumber(Math.max(0, prog.required - prog.delivered - prog.reserved))} remaining</td>
                  <td><Badge>{req.priority}</Badge></td>
                  <td><Button onClick={() => { select("/requests", req.id); router.push("/requests"); }}>Inspect</Button></td>
                </tr>;
              })}
            </DataTable>
          </>}

          {tab === "Response Plan" && <>
            <div className="inline-actions" style={{ justifyContent: "space-between" }}>
              <p className="muted" style={{ margin: 0 }}>Proposed and active relief orders generated for {selected.name}.</p>
              <div className="inline-actions">
                <Button onClick={async () => { setPlanning(true); await runSwarm(selected.id); setPlanning(false); router.push("/ai"); }} disabled={planning}>
                  <Zap size={15} /> {planning ? "Running AI…" : "Run AI Planning"}
                </Button>
                <Link href="/plans" className="button button-primary">Open Response Plans</Link>
              </div>
            </div>
            <DataTable headers={["Order", "Camp", "Supplier", "Vehicle", "Status", ""]} empty={!selectedOrders.length}>
              {selectedOrders.map(order => {
                const ctx = orderContext(scenario, order);
                return <tr key={order.id}>
                  <td className="mono">{order.id}</td>
                  <td><strong>{ctx.camp?.name}</strong></td>
                  <td>{ctx.supplier?.name}</td>
                  <td className="mono">{order.vehicleId ?? order.suggestedVehicleId ?? "Unassigned"}</td>
                  <td><Badge dot>{order.status}</Badge></td>
                  <td><Button onClick={() => { select("/plans", order.id); router.push("/plans"); }}>Review</Button></td>
                </tr>;
              })}
            </DataTable>
          </>}

          {tab === "Deliveries" && <>
            <div className="inline-actions" style={{ justifyContent: "space-between" }}>
              <p className="muted" style={{ margin: 0 }}>Dispatched and completed deliveries for this emergency.</p>
              <Link href="/fleet" className="button button-secondary">Open Fleet & Deliveries</Link>
            </div>
            <DataTable headers={["Order", "Vehicle", "Destination", "ETA", "Status", ""]} empty={!selectedDeliveries.length}>
              {selectedDeliveries.map(order => {
                const ctx = orderContext(scenario, order);
                return <tr key={order.id}>
                  <td className="mono">{order.id}</td>
                  <td className="mono">{order.vehicleId ?? "—"}</td>
                  <td><strong>{ctx.camp?.name}</strong></td>
                  <td>{order.etaMinutes} min</td>
                  <td><Badge dot>{order.status}</Badge></td>
                  <td><Button onClick={() => { select("/plans", order.id); router.push("/plans"); }}>Manage</Button></td>
                </tr>;
              })}
            </DataTable>
          </>}

          {tab === "Activity" && <Timeline events={selectedTimeline.slice(0, 20)} />}
        </div>
      </Panel>
    )}

    <WeatherPanel expanded />

    <Modal open={!!drawerIncident} onClose={closeModal} title={drawerIncident?.name ?? "Emergency details"} description={`${drawerIncident?.id ?? ""} · ${drawerIncident?.type ?? ""}`} drawer>
      {drawerIncident && <div className="dialog-body detail-body">
        <div className="inline-actions"><Badge dot>{drawerIncident.severity}</Badge><Badge dot>{drawerIncident.status}</Badge><Badge tone="amber">Simulated exercise</Badge></div>
        <Details>
          <Detail label="Affected population">{formatNumber(drawerIncident.population)}</Detail>
          <Detail label="Coordinates"><span className="mono">{drawerIncident.location.map(c => c.toFixed(4)).join(", ")}</span></Detail>
          <Detail label="Regions">{scenario.regions.filter(r => drawerIncident.regionIds.includes(r.id)).map(r => r.name).join(", ") || "None"}</Detail>
          <Detail label="Last updated">{formatDate(drawerIncident.updated)} · {formatTime(drawerIncident.updated)} IST</Detail>
          <Detail label="Weather">{drawerIncident.weather || "—"}</Detail>
          <Detail label="Risk">{drawerIncident.risk || "—"}</Detail>
        </Details>
        <div className="dialog-actions">
          <Button disabled={preferences.operationId === drawerIncident.id} onClick={() => { update({ operationId: drawerIncident.id }); notify("Active emergency updated"); }}>
            <Crosshair size={15} /> Set active operation
          </Button>
          <Button onClick={() => { const id = drawerIncident.id; closeModal(); edit({ kind: "incident", id }); }}>
            <Pencil size={15} /> Edit emergency
          </Button>
          <Button variant="primary" onClick={closeModal}><CheckCircle2 size={15} /> Done</Button>
        </div>
      </div>}
    </Modal>
  </>;
}
