"use client";

import { Play, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Modal, Progress } from "@/components/ui/primitives";
import { useOperations } from "@/store/operations";
import { operationId } from "@/data/scenario";
import type { OrderStatus } from "@/types/operations";

const steps = [
  ["Hyderabad flood response", "Operation SafeReach is a fictional emergency exercise."],
  ["Relief needs", "Inspect the affected regions, camps, and critical requests."],
  ["Run the swarm", "Start the seven specialists for the selected emergency."],
  ["Review collaboration", "The specialists hand off evidence and validated tool results."],
  ["Review relief proposals", "Select an order generated from current stock, demand, vehicles, and road access."],
  ["Approve a relief order", "Human approval reserves available inventory."],
  ["Dispatch the vehicle", "Assign an eligible vehicle, confirm simulated dispatch, and start GPS playback."],
  ["Block its route", "Simulate a closure on the assigned corridor."],
  ["Watch automatic replanning", "The route and logistics specialists reassess the impacted shipment."],
  ["Compare routes", "Compare distances and simulated travel times before authorising a diversion."],
  ["Approve the diversion", "Apply the proposed route and resume the shipment under operator control."],
  ["Confirm delivery", "Record receipt and inspect the persisted order, stock, and fulfilment changes."],
] as const;

export function GuidedDemo() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [workflowId, setWorkflowId] = useState("");
  const [orderId, setOrderId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const state = useOperations();
  const scenario = state.scenario;
  const workflow = scenario.workflows?.find(row => row.id === workflowId);
  const candidates = scenario.orders.filter(order => workflow?.orderIds.includes(order.id));
  const selected = candidates.find(row => row.id === orderId) ?? candidates[0];
  const comparison = scenario.comparison?.assignments?.some(assignment => assignment.orderId === selected?.id) ? scenario.comparison : undefined;
  const incident = scenario.incidents.find(row => row.id === operationId);

  async function act() {
    setBusy(true);
    try {
      if (step === 2) {
        const run = await state.runSwarm(operationId);
        if (run.ok && run.id) { setWorkflowId(run.id); setStep(3); }
        setNotice(run.message);
      } else if (selected) {
        const change = async (target: OrderStatus) => state.changeOrder(selected.id, target, target === "Assigned" ? selected.suggestedVehicleId : undefined, undefined, target === "Approved" && !!selected.reviewNote);
        const current = selected.status;
        if (step === 5 && current === "Pending approval") setNotice((await change("Approved")).message);
        if (step === 6) {
          if (current === "Approved") { const value = await change("Assigned"); if (!value.ok) { setNotice(value.message); return; } }
          const value = await change("Dispatched");
          setNotice(value.message);
          if (value.ok && !scenario.tracking?.startedAt) await state.tracking("start");
        }
        if (step === 7 && selected.routeId) setNotice((await state.runSimulation({ type: "road-block", restrictionId: selected.routeId })).message);
        if (step === 10) setNotice((await state.runSimulation({ type: "approve-plan" })).message);
        if (step === 11) setNotice((await change("Delivered")).message);
      }
    } finally { setBusy(false); }
  }
  const action = step === 2 ? "Run AI Swarm"
    : step === 5 && selected?.status === "Pending approval" ? selected.reviewNote ? "Acknowledge review and approve" : "Approve selected order"
    : step === 6 && (selected?.status === "Approved" || selected?.status === "Assigned") ? "Confirm simulated dispatch"
    : step === 7 && selected?.routeId && ["In transit", "Dispatched"].includes(selected.status) && !comparison ? "Block assigned route"
    : step === 10 && comparison && !comparison.approved && !comparison.rejected ? "Approve revised plan"
    : step === 11 && selected?.status === "In transit" && comparison?.approved ? "Confirm delivery" : undefined;
  const reset = () => { setStep(0); setWorkflowId(""); setOrderId(""); setNotice(""); };
  return <>
    <Button variant="primary" onClick={() => { state.updatePreferences({ operationId }); setOpen(true); }}><Play size={16} /> Start Guided Demo</Button>
    <Modal open={open} onClose={() => setOpen(false)} title="SafeReach guided demo" description="Follow an actual exercise from relief demand through confirmed delivery." drawer>
      <div className="dialog-body detail-body">
        <div className="inline-actions"><Badge tone="sky">Step {step + 1} of {steps.length}</Badge>{workflow && <Badge>{workflow.status}</Badge>}</div>
        <Progress value={(step + 1) / steps.length * 100} label="Guided demo step" />
        <h3>{steps[step][0]}</h3><p>{steps[step][1]}</p>
        {step < 2 && <p className="notice">{incident?.name} · {incident?.regionIds.length ?? 0} affected regions · {scenario.requests.filter(row => row.incidentId === operationId && row.priority === "Critical").length} critical requests</p>}
        {step === 3 && <ul className="plain-list">{(workflow?.messages ?? []).map(message => <li key={message.id}><span>{message.sender} → {message.receiver}</span><small>{message.summary}</small></li>)}</ul>}
        {step >= 4 && candidates.length > 0 && <label className="field">Relief order<select aria-label="Guided relief order" value={selected?.id ?? ""} onChange={event => setOrderId(event.target.value)} disabled={step >= 6}>
          {candidates.map(order => <option key={order.id} value={order.id}>{order.id} · {order.status}</option>)}
        </select></label>}
        {step >= 8 && comparison && <div className="notice">Original {comparison.original.minutes} min · Revised {comparison.revised.minutes} min · {comparison.impacted ?? 0} affected orders</div>}
        {step === 5 && selected?.reviewNote && <div className="notice"><strong>AI review</strong> {selected.reviewNote}</div>}
        {step === 11 && selected?.status === "Delivered" && <div className="notice">Delivery confirmed. Demand and fleet records reflect {selected.id}.</div>}
        {notice && <p role="status" className="muted">{notice}</p>}
        {action && <Button variant="primary" disabled={busy} onClick={() => void act()}>{busy ? "Working…" : action}</Button>}
        <div className="inline-actions">
          <Button disabled={busy || step === 0} onClick={() => setStep(value => value - 1)}>Previous</Button>
          <Button disabled={busy || step === steps.length - 1} onClick={() => setStep(value => value + 1)}>Next</Button>
          <Button disabled={busy} onClick={reset}><RotateCcw size={14} /> Restart guide</Button>
          <Button onClick={() => setOpen(false)}>Exit demo</Button>
        </div>
      </div>
    </Modal>
  </>;
}
