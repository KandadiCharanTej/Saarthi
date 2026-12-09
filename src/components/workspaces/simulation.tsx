"use client";

import { AlertTriangle, Boxes, CloudRain, GitBranch, ListPlus, LockKeyhole, ShieldCheck, Truck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Field, Modal, PageHeader, Panel, Select } from "@/components/ui/primitives";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import type { Scenario, SimulationEvent } from "@/types/operations";
import { GpsPanel } from "./gps-panel";
import { OperationsMap } from "@/components/maps/operations-map";
import { GuidedDemo } from "./guided-demo";
import { getResource } from "@/lib/operations";

export function PlanComparison({ comparison }: { comparison?: Scenario["comparison"] }) {
  if (!comparison) return <p className="notice">Generate a diversion in Crisis Simulation to compare it with the original corridor.</p>;
  const { original, revised, approved } = comparison;
  const delta = revised.minutes - original.minutes;
  return <div className="comparison">
    {[original, revised].map((plan, index) => <div key={index}><small>{index ? "Revised plan" : "Original plan"}</small><strong>{plan.name}</strong>
      <b>{plan.minutes} min{plan.kilometers !== undefined && ` · ${plan.kilometers.toFixed(1)} km`}</b>
      <span>{plan.fulfilment}% delivered · {plan.utilisation}% fleet in use</span>
      <span>{plan.criticalServed ?? 0} critical requests served · {plan.vehicles ?? 0} vehicles in plan</span>
    </div>)}
    <footer><Badge tone={approved ? "teal" : comparison.rejected ? "red" : "amber"}>{approved ? "Human approved" : comparison.rejected ? "Rejected" : "Pending review"}</Badge>
      <span>{delta >= 0 ? "+" : ""}{delta} min estimated transit · {comparison.impacted ?? 0} impacted orders</span></footer>
    {!!comparison.unresolved?.length && <footer><span className="text-amber">Unresolved · {comparison.unresolved.join(", ")}</span></footer>}
    {!!comparison.assignments?.length && <footer><span>{comparison.assignments.map(entry => `${entry.orderId} · ${entry.supplierId ?? "Current warehouse"} · ${entry.vehicleId}`).join(" / ")}</span></footer>}
    {!!revised.resources?.length && <footer><details><summary>Commitments and shortages by resource</summary>
      <ul className="plain-list">{revised.resources.map((row, index) => {
        const resource = getResource(row.resource);
        const before = original.resources?.[index];
        return <li key={row.resource}>{resource.name}<small>Committed {before?.committed ?? 0} → {row.committed} {resource.unit} · Shortage {before?.shortage ?? 0} → {row.shortage} {resource.unit}</small></li>;
      })}</ul></details></footer>}
  </div>;
}

type EventType = SimulationEvent["type"];
const actions = [
  { type: "start-flood", label: "Start flood exercise", detail: "Escalate the active incident to flood response.", icon: CloudRain },
  { type: "demand-surge", label: "Simulate demand surge", detail: "Increase the selected request quantities by 25%.", icon: ListPlus },
  { type: "road-block", label: "Block a corridor", detail: "Add a road restriction and mark a route blocked.", icon: AlertTriangle },
  { type: "vehicle-breakdown", label: "Trigger vehicle breakdown", detail: "Take the vehicle out of service and queue active work for reassignment.", icon: Truck },
  { type: "supplier-shortage", label: "Reduce supplier stock", detail: "Halve available stock and keep existing reservations.", icon: Boxes },
  { type: "supplier-unavailable", label: "Disable supplier", detail: "Hold reserved orders for reassessment and keep issued cargo in transit.", icon: Boxes },
  { type: "delivery-delay", label: "Introduce delivery delay", detail: "Add time to the affected order and pause its GPS position.", icon: Truck },
  { type: "critical-request", label: "Add critical relief request", detail: "Request drinking water and shelter kits for a camp.", icon: ListPlus },
  { type: "delivery-progress", label: "Advance delivery", detail: "Advance a dispatched shipment and update its simulated GPS position.", icon: Truck },
  { type: "replan", label: "Generate revised route", detail: "Build a simulated diversion around a blocked corridor.", icon: GitBranch },
  { type: "approve-plan", label: "Approve revised plan", detail: "Record the operator's approval of the exercise diversion.", icon: ShieldCheck },
  { type: "reject-plan", label: "Reject revised plan", detail: "Keep affected deliveries in review and retain the rejected proposal.", icon: AlertTriangle },
] as const;

type Preview = { revision: number; before: { resources: { id: string; name: string; unit: string; shortage: number; planned: number }[]; requests: number; vehicles: number; kilometers: number; minutes: number };
  after: Preview["before"]; consequences: string[]; affected: string[]; analysis?: { source: string; summary: string } };
function SimulationContent({ close }: { close?: () => void }) {
  const [type, setType] = useState<EventType>("start-flood");
  const [target, setTarget] = useState("");
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [previewError, setPreviewError] = useState("");
  const [delay, setDelay] = useState(20);
  const scenario = useOperations(state => state.scenario);
  const operationId = useOperations(state => state.preferences.operationId);
  const run = useOperations(state => state.runSimulation);
  const action = actions.find(entry => entry.type === type)!;
  const options = type === "demand-surge" ? scenario.requests.map(entry => ({ id: entry.id, label: `${entry.id} · ${scenario.camps.find(camp => camp.id === entry.campId)?.name}` }))
    : type === "road-block" ? scenario.routes.filter(route => route.status !== "Blocked").map(entry => ({ id: entry.id, label: entry.name }))
    : type === "vehicle-breakdown" ? scenario.vehicles.filter(entry => entry.status !== "Breakdown").map(entry => ({ id: entry.id, label: `${entry.id} · ${entry.type}` }))
    : type === "supplier-shortage" || type === "supplier-unavailable" ? scenario.suppliers.filter(entry => entry.available).map(entry => ({ id: entry.id, label: entry.name }))
    : type === "critical-request" ? scenario.camps.filter(camp => scenario.incidents.find(incident => incident.id === operationId)?.regionIds.includes(camp.regionId)).map(entry => ({ id: entry.id, label: entry.name }))
    : type === "delivery-progress" || type === "delivery-delay" ? scenario.orders.filter(order => ["Dispatched", "In transit"].includes(order.status)).map(order => ({ id: order.id, label: `${order.id} · ${order.status}` })) : [];
  const hasTarget = ["demand-surge", "road-block", "vehicle-breakdown", "supplier-shortage", "supplier-unavailable", "critical-request", "delivery-progress", "delivery-delay"].includes(type);
  const disabled = saving || (hasTarget && !options.some(entry => entry.id === target)) || (["approve-plan", "reject-plan"].includes(type) && (!scenario.comparison || scenario.comparison.approved || scenario.comparison.rejected))
    || (type === "replan" && !scenario.routes.some(route => route.status === "Blocked") && !scenario.orders.some(order => order.status === "Replanning required"));
  function selectedEvent(): SimulationEvent {
    switch (type) {
      case "demand-surge": return { type, requestId: target };
      case "road-block": return { type, restrictionId: target };
      case "vehicle-breakdown": return { type, vehicleId: target };
      case "supplier-shortage": case "supplier-unavailable": return { type, supplierId: target };
      case "critical-request": return { type, campId: target, incidentId: operationId };
      case "delivery-progress": return { type, orderId: target };
      case "delivery-delay": return { type, orderId: target, minutes: delay };
      default: return { type };
    }
  }
  async function apply(previewOnly = false) {
    setSaving(true); setPreviewError("");
    try {
      const event = selectedEvent();
      if (!previewOnly) { await run(event); setPreview(undefined); return; }
      const response = await fetch("/api/intelligence", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview", incidentId: operationId, events: [event] }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Preview unavailable.");
      setPreview(data as Preview);
    } catch (issue) { setPreviewError(issue instanceof Error ? issue.message : "Preview unavailable."); }
    finally { setSaving(false); }
  }
  return <div className="dialog-body detail-body">
    <div className="notice"><LockKeyhole size={17} /> Exercise controls update the shared demonstration database.</div>
    <div className="simulation-options">{actions.map(entry => <button key={entry.type} type="button" aria-pressed={type === entry.type} onClick={() => { setType(entry.type); setTarget(""); setPreview(undefined); }}>
      <entry.icon size={16} /><span>{entry.label}</span>
    </button>)}</div>
    <div className="simulation-action"><strong>{action.label}</strong><p>{action.detail}</p>
      {hasTarget && <Field label="Scenario record"><Select value={target} onChange={event => { setTarget(event.target.value); setPreview(undefined); }}><option value="">Select a record</option>
        {options.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
      </Select></Field>}
      {type === "delivery-delay" && <Field label="Delay in simulated minutes"><input type="number" min={1} max={240} value={delay} onChange={event => setDelay(Number(event.target.value))} /></Field>}
      {type === "approve-plan" && disabled && <p className="muted">Generate a revised route before recording approval.</p>}
      <div className="inline-actions"><Button variant="primary" onClick={() => void apply()} disabled={disabled}>{action.label}</Button>
        {!["replan", "approve-plan", "reject-plan", "delivery-progress"].includes(type) && <Button onClick={() => void apply(true)} disabled={disabled}>Preview scenario</Button>}</div>
    </div>
    {previewError && <p className="notice" role="alert">{previewError}</p>}
    {preview && <section>
      <div className="inline-actions"><h3>What-if comparison</h3><Badge tone="amber">Hypothetical · snapshot {preview.revision}</Badge></div>
      <p>{preview.consequences.join(" ")} {preview.affected.length} affected deliveries.</p>
      {preview.analysis && <p><Badge tone="sky">{preview.analysis.source}</Badge> {preview.analysis.summary}</p>}
      <p className="muted">Requests with proposed allocations {preview.before.requests} → {preview.after.requests} · Vehicles {preview.before.vehicles} → {preview.after.vehicles} · {preview.before.kilometers.toFixed(1)} → {preview.after.kilometers.toFixed(1)} km · {preview.before.minutes} → {preview.after.minutes} min</p>
      <ul className="plain-list">{preview.after.resources.map((row, index) => <li key={row.id}><strong>{row.name}</strong>
        <small>Planned {preview.before.resources[index].planned} → {row.planned} {row.unit} · Shortage {preview.before.resources[index].shortage} → {row.shortage} {row.unit}</small>
      </li>)}</ul>
    </section>}
    <section><h3>Route plan comparison</h3><PlanComparison comparison={scenario.comparison} /></section>
    <div className="dialog-actions"><Link href="/simulation" className="button button-secondary" onClick={close}>Open simulation workspace</Link><Link href="/operations" className="button button-secondary" onClick={close}>Track relief orders</Link>{close && <Button onClick={close}>Close</Button>}</div>
  </div>;
}
export function CrisisWorkspace() {
  const scenario = useOperations(state => state.scenario);
  return <>
    <PageHeader title="Crisis Simulation" description="Test Operation SafeReach, compare outcomes, and approve changes to active exercise deliveries." action={<GuidedDemo />} />
    <GpsPanel expanded />
    <div className="analytics-grid">
      <Panel title="Exercise controls"><SimulationContent /></Panel>
      <div>
        <Panel title="Simulated vehicle and route map" className="workspace-panel"><OperationsMap mode="full" /></Panel>
        <Panel title="Operational event timeline"><div className="panel-content"><ul className="plain-list">{scenario.events.slice(0, 15).map(event => (
          <li key={event.id}><span><strong>{event.title}</strong><small className="block">{event.detail}</small></span><small>{event.source ?? "Exercise"} · {new Date(event.time).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST</small></li>
        ))}</ul></div></Panel>
      </div>
    </div>
  </>;
}

export function SimulationDialog() {
  const open = useInterface(state => state.simulation);
  const show = useInterface(state => state.showSimulation);
  const close = () => show(false);
  return <Modal open={open} onClose={close} title="Crisis Simulation" description="Exercise local response decisions using the fictional SafeReach scenario." drawer>
    {open && <SimulationContent close={close} />}
  </Modal>;
}
