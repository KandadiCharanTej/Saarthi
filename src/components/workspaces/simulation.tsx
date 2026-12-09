"use client";

import { AlertTriangle, Boxes, CloudRain, GitBranch, ListPlus, LockKeyhole, ShieldCheck, Truck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Field, Modal, Select } from "@/components/ui/primitives";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import type { Scenario, SimulationEvent } from "@/types/operations";

export function PlanComparison({ comparison }: { comparison?: Scenario["comparison"] }) {
  if (!comparison) return <p className="notice">Generate a diversion in Crisis Simulation to compare it with the original corridor.</p>;
  const { original, revised, approved } = comparison;
  const delta = revised.minutes - original.minutes;
  return <div className="comparison">
    <div><small>Original plan</small><strong>{original.name}</strong><b>{original.minutes} min</b><span>{original.fulfilment}% camp fulfilment · {original.utilisation}% fleet use</span></div>
    <div><small>Revised plan</small><strong>{revised.name}</strong><b>{revised.minutes} min</b><span>{revised.fulfilment}% camp fulfilment · {revised.utilisation}% fleet use</span></div>
    <footer><Badge tone={approved ? "teal" : "amber"}>{approved ? "Human approved" : "Pending review"}</Badge>
      <span>{delta >= 0 ? "+" : ""}{delta} min ETA · {revised.fulfilment - original.fulfilment} pp fulfilment · {revised.utilisation - original.utilisation} pp utilisation</span></footer>
  </div>;
}

type EventType = SimulationEvent["type"];
const actions = [
  { type: "start-flood", label: "Start flood exercise", detail: "Escalate the active incident to flood response.", icon: CloudRain },
  { type: "demand-surge", label: "Simulate demand surge", detail: "Increase the selected request quantities by 25%.", icon: ListPlus },
  { type: "road-block", label: "Block a corridor", detail: "Add a road restriction and mark a route blocked.", icon: AlertTriangle },
  { type: "vehicle-breakdown", label: "Trigger vehicle breakdown", detail: "Take the vehicle out of service and queue active work for reassignment.", icon: Truck },
  { type: "supplier-shortage", label: "Reduce supplier stock", detail: "Halve available stock and keep existing reservations.", icon: Boxes },
  { type: "critical-request", label: "Add critical relief request", detail: "Request drinking water and shelter kits for a camp.", icon: ListPlus },
  { type: "replan", label: "Generate revised route", detail: "Build a simulated diversion around a blocked corridor.", icon: GitBranch },
  { type: "approve-plan", label: "Approve revised plan", detail: "Record the operator's approval of the exercise diversion.", icon: ShieldCheck },
] as const;

function SimulationContent({ close }: { close: () => void }) {
  const [type, setType] = useState<EventType>("start-flood");
  const [target, setTarget] = useState("");
  const scenario = useOperations(state => state.scenario);
  const operationId = useOperations(state => state.preferences.operationId);
  const run = useOperations(state => state.runSimulation);
  const action = actions.find(entry => entry.type === type)!;
  const options = type === "demand-surge" ? scenario.requests.map(entry => ({ id: entry.id, label: `${entry.id} · ${scenario.camps.find(camp => camp.id === entry.campId)?.name}` }))
    : type === "road-block" ? scenario.routes.filter(route => route.status !== "Blocked").map(entry => ({ id: entry.id, label: entry.name }))
    : type === "vehicle-breakdown" ? scenario.vehicles.filter(entry => entry.status !== "Breakdown").map(entry => ({ id: entry.id, label: `${entry.id} · ${entry.type}` }))
    : type === "supplier-shortage" ? scenario.suppliers.filter(entry => entry.available).map(entry => ({ id: entry.id, label: entry.name }))
    : type === "critical-request" ? scenario.camps.map(entry => ({ id: entry.id, label: entry.name })) : [];
  const hasTarget = ["demand-surge", "road-block", "vehicle-breakdown", "supplier-shortage", "critical-request"].includes(type);
  const disabled = (hasTarget && !options.some(entry => entry.id === target)) || (type === "approve-plan" && (!scenario.comparison || scenario.comparison.approved))
    || (type === "replan" && !scenario.routes.some(route => route.status === "Blocked"));
  function apply() {
    switch (type) {
      case "demand-surge": run({ type, requestId: target }); break;
      case "road-block": run({ type, restrictionId: target }); break;
      case "vehicle-breakdown": run({ type, vehicleId: target }); break;
      case "supplier-shortage": run({ type, supplierId: target }); break;
      case "critical-request": run({ type, campId: target, incidentId: operationId }); break;
      default: run({ type });
    }
  }
  return <div className="dialog-body detail-body">
    <div className="notice"><LockKeyhole size={17} /> Exercise controls only affect local demonstration records.</div>
    <div className="simulation-options">{actions.map(entry => <button key={entry.type} type="button" aria-pressed={type === entry.type} onClick={() => { setType(entry.type); setTarget(""); }}>
      <entry.icon size={16} /><span>{entry.label}</span>
    </button>)}</div>
    <div className="simulation-action"><strong>{action.label}</strong><p>{action.detail}</p>
      {hasTarget && <Field label="Scenario record"><Select value={target} onChange={event => setTarget(event.target.value)}><option value="">Select a record</option>
        {options.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
      </Select></Field>}
      {type === "approve-plan" && disabled && <p className="muted">Generate a revised route before recording approval.</p>}
      <Button variant="primary" onClick={apply} disabled={disabled}>{action.label}</Button>
    </div>
    <section><h3>Route plan comparison</h3><PlanComparison comparison={scenario.comparison} /></section>
    <div className="dialog-actions"><Link href="/operations" className="button button-secondary" onClick={close}>Track relief orders</Link><Button onClick={close}>Close</Button></div>
  </div>;
}

export function SimulationDialog() {
  const open = useInterface(state => state.simulation);
  const show = useInterface(state => state.showSimulation);
  const close = () => show(false);
  return <Modal open={open} onClose={close} title="Crisis Simulation" description="Exercise local response decisions using the fictional SafeReach scenario." drawer>
    {open && <SimulationContent close={close} />}
  </Modal>;
}
