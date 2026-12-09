"use client";

import { AlertTriangle, Boxes, CheckCircle2, CloudRain, GitBranch, ListPlus, ShieldCheck, Truck, XCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { OperationsMap } from "@/components/maps/operations-map";
import { Badge, Button, Field, HelpHint, Modal, PageHeader, Panel, Select } from "@/components/ui/primitives";
import { getResource } from "@/lib/operations";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import type { Scenario, SimulationEvent } from "@/types/operations";
import { GpsPanel } from "./gps-panel";
import { GuidedDemo } from "./guided-demo";

export function PlanComparison({ comparison }: { comparison?: Scenario["comparison"] }) {
  const run = useOperations(state => state.runSimulation);
  const [busy, setBusy] = useState(false);

  if (!comparison) {
    return <p className="notice">Trigger a disruption (for example, <strong>A road becomes blocked</strong>) and calculate a revised plan to inspect a side-by-side comparison here.</p>;
  }
  const { original, revised, approved, rejected } = comparison;
  const delta = revised.minutes - original.minutes;
  const pendingApproval = !approved && !rejected;

  async function decide(type: "approve-plan" | "reject-plan") {
    setBusy(true);
    await run({ type });
    setBusy(false);
  }

  return <div className="comparison" data-tour="plan-comparison">
    <div>
      <small>Original plan (before disruption)</small>
      <strong>{original.name}</strong>
      <b>{original.minutes} min{original.kilometers !== undefined && ` · ${original.kilometers.toFixed(1)} km`}</b>
      <span>{original.fulfilment}% demand delivered · {original.utilisation}% fleet used</span>
      <span>{original.criticalServed ?? 0} critical requests served · {original.vehicles ?? 0} vehicles</span>
    </div>
    <div className="is-revised">
      <small>Revised AI plan (after disruption)</small>
      <strong>{revised.name}</strong>
      <b>{revised.minutes} min{revised.kilometers !== undefined && ` · ${revised.kilometers.toFixed(1)} km`}</b>
      <span>{revised.fulfilment}% demand delivered · {revised.utilisation}% fleet used</span>
      <span>{revised.criticalServed ?? 0} critical requests served · {revised.vehicles ?? 0} vehicles</span>
    </div>
    <footer>
      <Badge tone={approved ? "teal" : rejected ? "red" : "amber"} dot>
        {approved ? "Approved by operator" : rejected ? "Rejected" : "Awaiting operator approval"}
      </Badge>
      <span>{delta >= 0 ? "+" : ""}{delta} min travel difference · {comparison.impacted ?? 0} affected {comparison.impacted === 1 ? "order" : "orders"}</span>
    </footer>
    {!!comparison.unresolved?.length && <footer><span className="text-critical">Unresolved orders: {comparison.unresolved.join(", ")}</span></footer>}
    {!!comparison.assignments?.length && <footer>
      <span>Proposed reassignments: {comparison.assignments.map(entry => `${entry.orderId} via ${entry.routeId} (${entry.vehicleId})`).join(" · ")}</span>
    </footer>}
    {!!revised.resources?.length && <footer>
      <details>
        <summary style={{ cursor: "pointer", fontSize: 12, color: "var(--info)", fontWeight: 550 }}>View recalculated resource commitments</summary>
        <ul className="plain-list">{revised.resources.map((row, index) => {
          const resource = getResource(row.resource);
          const before = original.resources?.[index];
          return <li key={row.resource}>{resource.name}<small>Committed {before?.committed ?? 0} → {row.committed} {resource.unit} · Shortage {before?.shortage ?? 0} → {row.shortage} {resource.unit}</small></li>;
        })}</ul>
      </details>
    </footer>}
    {pendingApproval && <footer style={{ paddingTop: 8, borderTop: "1px solid var(--soft-border)" }}>
      <Button variant="success" disabled={busy} onClick={() => void decide("approve-plan")}><CheckCircle2 size={15} /> Approve Revised Plan</Button>
      <Button variant="danger" disabled={busy} onClick={() => void decide("reject-plan")}><XCircle size={15} /> Reject Plan</Button>
    </footer>}
  </div>;
}

type EventType = SimulationEvent["type"];
const actions: readonly {
  type: EventType;
  label: string;
  happened: string;
  aiChecks: string;
  operatorStep: string;
  icon: typeof CloudRain;
}[] = [
  {
    type: "road-block",
    label: "A road becomes blocked",
    happened: "Closes a selected corridor segment due to simulated floodwater or obstruction.",
    aiChecks: "Route Planner checks all active deliveries using that road and searches for feasible diversions.",
    operatorStep: "Review the before-and-after route comparison and approve the safe diversion.",
    icon: AlertTriangle,
  },
  {
    type: "vehicle-breakdown",
    label: "A delivery vehicle breaks down",
    happened: "Marks an active vehicle as broken down and holds its assigned order for reassignment.",
    aiChecks: "Fleet Coordinator searches for an available replacement vehicle with sufficient payload capacity.",
    operatorStep: "Approve the replacement vehicle assignment in the revised plan.",
    icon: Truck,
  },
  {
    type: "supplier-shortage",
    label: "A supplier runs low on stock",
    happened: "Halves unreserved inventory at a warehouse while protecting already-approved reservations.",
    aiChecks: "Supply Finder recalculates remaining stock gaps and identifies backup suppliers.",
    operatorStep: "Review updated shortages and generate supplemental proposals if needed.",
    icon: Boxes,
  },
  {
    type: "supplier-unavailable",
    label: "A supplier becomes unavailable",
    happened: "Disables a warehouse and places unissued reserved orders into replanning.",
    aiChecks: "Supply Finder and Route Planner locate alternate warehouses and new delivery corridors.",
    operatorStep: "Approve the supplier switch in the revised plan.",
    icon: Boxes,
  },
  {
    type: "demand-surge",
    label: "Emergency demand increases",
    happened: "Increases requested supply quantities by 25% and escalates the request to Critical.",
    aiChecks: "Demand Planner reprioritizes the camp and evaluates remaining warehouse stock.",
    operatorStep: "Generate or adjust response plans to cover the higher requirement.",
    icon: ListPlus,
  },
  {
    type: "critical-request",
    label: "A new relief camp requires help",
    happened: "Adds an urgent request for 2,400 L of drinking water and 120 shelter kits.",
    aiChecks: "Demand Planner scores the new critical request against current supply and fleet capacity.",
    operatorStep: "Run AI Coordination or review new proposed relief orders.",
    icon: ListPlus,
  },
  {
    type: "delivery-delay",
    label: "A delivery is delayed",
    happened: "Adds delay minutes to an in-transit order and pauses its GPS movement.",
    aiChecks: "Route Planner checks whether the delay impacts deadlines or requires an alternative corridor.",
    operatorStep: "Monitor updated ETA or adjust vehicle dispatch.",
    icon: Truck,
  },
  {
    type: "delivery-progress",
    label: "Advance a delivery on its route",
    happened: "Advances a dispatched shipment by 25% along its route for quick testing.",
    aiChecks: "Updates simulated GPS coordinates and remaining travel time.",
    operatorStep: "Confirm delivery receipt once the shipment reaches the relief camp.",
    icon: Truck,
  },
  {
    type: "start-flood",
    label: "Escalate flood severity",
    happened: "Increases affected population and requested quantities across the active flood emergency by 15%.",
    aiChecks: "All 7 AI specialists re-evaluate regional exposure, demand, and resource allocation.",
    operatorStep: "Inspect updated priorities and review generated proposals.",
    icon: CloudRain,
  },
  {
    type: "replan",
    label: "Recalculate affected deliveries",
    happened: "Generates a fresh diversion plan for any blocked or replanning-required shipments.",
    aiChecks: "Route Planner and Relief Coordinator compute an alternate supplier, vehicle, and path.",
    operatorStep: "Compare original vs. revised metrics and approve or reject.",
    icon: GitBranch,
  },
  {
    type: "approve-plan",
    label: "Approve revised plan",
    happened: "Records operator approval and resumes affected deliveries on the revised route/vehicle.",
    aiChecks: "Revalidates vehicle compatibility, stock availability, and route restrictions.",
    operatorStep: "Monitor resumed vehicles in Fleet & Deliveries.",
    icon: ShieldCheck,
  },
  {
    type: "reject-plan",
    label: "Reject revised plan",
    happened: "Rejects the proposed diversion and keeps affected orders flagged for manual review.",
    aiChecks: "Preserves current restrictions until a new alternative is chosen.",
    operatorStep: "Adjust suppliers, vehicles, or restrictions and replan.",
    icon: AlertTriangle,
  },
];

type Preview = {
  revision: number;
  before: { resources: { id: string; name: string; unit: string; shortage: number; planned: number }[]; requests: number; vehicles: number; kilometers: number; minutes: number };
  after: Preview["before"];
  consequences: string[];
  affected: string[];
  analysis?: { source: string; summary: string };
};

function SimulationContent({ close }: { close?: () => void }) {
  const [type, setType] = useState<EventType>("road-block");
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
    : type === "road-block" ? scenario.routes.filter(route => route.status !== "Blocked").map(entry => ({ id: entry.id, label: `${entry.name}${entry.vehicleId ? ` (Active: ${entry.vehicleId})` : ""}` }))
    : type === "vehicle-breakdown" ? scenario.vehicles.filter(entry => entry.status !== "Breakdown").map(entry => ({ id: entry.id, label: `${entry.id} · ${entry.type} (${entry.status})` }))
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
      const response = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview", incidentId: operationId, events: [event] }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Preview unavailable.");
      setPreview(data as Preview);
    } catch (issue) { setPreviewError(issue instanceof Error ? issue.message : "Preview unavailable."); }
    finally { setSaving(false); }
  }

  return <div className="dialog-body detail-body" data-tour="simulator-controls">
    <div className="notice">
      <ShieldCheck size={17} />
      <div>
        <strong>Interactive Response Demonstration</strong>
        <p>Use <strong>Preview impact</strong> to test a scenario without saving changes, or apply the event to trigger autonomous AI replanning.</p>
      </div>
    </div>

    <div className="simulation-options">
      {actions.map(entry => <button key={entry.type} type="button" aria-pressed={type === entry.type} onClick={() => { setType(entry.type); setTarget(""); setPreview(undefined); }}>
        <entry.icon size={16} /><span>{entry.label}</span>
      </button>)}
    </div>

    <div className="simulation-action">
      <strong>{action.label}</strong>
      <p><strong>What happens:</strong> {action.happened}</p>
      <p><strong>What AI checks:</strong> {action.aiChecks}</p>
      <p><strong>What you approve:</strong> {action.operatorStep}</p>

      {hasTarget && <Field label="Select affected route, vehicle, supplier, or camp">
        <Select value={target} onChange={event => { setTarget(event.target.value); setPreview(undefined); }}>
          <option value="">Choose a target…</option>
          {options.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
        </Select>
      </Field>}

      {type === "delivery-delay" && <Field label="Delay duration (simulated minutes)">
        <input type="number" min={1} max={240} value={delay} onChange={event => setDelay(Number(event.target.value))} />
      </Field>}

      {type === "approve-plan" && disabled && <p className="muted">Trigger a disruption and generate a revised route before recording approval.</p>}

      <div className="inline-actions">
        <Button variant="primary" title="Apply this disruption to the shared scenario and trigger AI response" onClick={() => void apply()} disabled={disabled}>{saving ? "Applying…" : action.label}</Button>
        {!["replan", "approve-plan", "reject-plan", "delivery-progress"].includes(type) && (
          <Button title="Simulate what would happen on an isolated copy without saving any changes" onClick={() => void apply(true)} disabled={disabled}>Preview impact (without saving)</Button>
        )}
      </div>
    </div>

    {previewError && <p className="form-error" role="alert">{previewError}</p>}

    {preview && <section className="panel panel-content">
      <div className="inline-actions" style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0 }}>What-if Impact Preview</h3>
        <Badge tone="amber">Hypothetical · Not saved yet</Badge>
      </div>
      <p style={{ margin: "0 0 6px" }}>{preview.consequences.join(" ")} <strong>{preview.affected.length} active deliveries affected.</strong></p>
      {preview.analysis && <p style={{ margin: "0 0 8px" }}><Badge tone="sky">{preview.analysis.source}</Badge> {preview.analysis.summary}</p>}
      <p className="muted" style={{ fontSize: 12.5 }}>
        Planned requests: {preview.before.requests} → {preview.after.requests} · Vehicles: {preview.before.vehicles} → {preview.after.vehicles} · Distance: {preview.before.kilometers.toFixed(1)} → {preview.after.kilometers.toFixed(1)} km · Travel time: {preview.before.minutes} → {preview.after.minutes} min
      </p>
      <ul className="plain-list">{preview.after.resources.map((row, index) => <li key={row.id}><strong>{row.name}</strong>
        <small>Planned {preview.before.resources[index].planned} → {row.planned} {row.unit} · Shortage {preview.before.resources[index].shortage} → {row.shortage} {row.unit}</small>
      </li>)}</ul>
    </section>}

    <section>
      <h3>Before & After Plan Comparison</h3>
      <PlanComparison comparison={scenario.comparison} />
    </section>

    <div className="dialog-actions">
      <Link href="/plans" className="button button-secondary" onClick={close}>Open Response Plans</Link>
      {close && <Button onClick={close}>Close</Button>}
    </div>
  </div>;
}

export function CrisisWorkspace() {
  const scenario = useOperations(state => state.scenario);
  return <>
    <PageHeader
      title="Crisis Simulator"
      description="Test how the AI response system adapts when emergency conditions change."
      action={<>
        <HelpHint label="How road-blockage replanning works" text="Select 'A road becomes blocked', pick an active route (e.g. Uppal primary corridor), and click it. Affected orders enter 'Replanning required' and the Route Planner + Relief Coordinator generate an alternative corridor for your approval." />
        <GuidedDemo variant="secondary" />
      </>}
    />
    <GpsPanel expanded />
    <div className="analytics-grid">
      <Panel title="Test Disruption Scenarios" subtitle="Choose an unexpected event to simulate and observe autonomous AI adaptation">
        <SimulationContent />
      </Panel>
      <div className="workspace-stack">
        <Panel title="Live Simulation Map" subtitle="Blocked corridors turn red; revised routes appear as alternatives" className="map-panel">
          <OperationsMap mode="full" />
        </Panel>
        <Panel title="Recent Adaptation Events" subtitle="Chronological log of disruptions, AI replanning, and approvals">
          <div className="panel-content">
            <ul className="plain-list">{scenario.events.slice(0, 12).map(event => (
              <li key={event.id}>
                <span><strong>{event.title}</strong><small className="block">{event.detail}</small></span>
                <small>{event.source ?? "Exercise"} · {new Date(event.time).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST</small>
              </li>
            ))}</ul>
          </div>
        </Panel>
      </div>
    </div>
  </>;
}

export function SimulationDialog() {
  const open = useInterface(state => state.simulation);
  const show = useInterface(state => state.showSimulation);
  const close = () => show(false);
  return <Modal open={open} onClose={close} title="Crisis Simulator" description="Test how the AI response system adapts when emergency conditions change." drawer>
    {open && <SimulationContent close={close} />}
  </Modal>;
}
