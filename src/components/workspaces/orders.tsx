"use client";

import { PackageCheck, Plus, ShieldCheck } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, DataTable, Detail, Details, Field, Filter, Modal, PageHeader, Panel, Progress, SearchBox, Select } from "@/components/ui/primitives";
import { formatNumber, getResource, metrics, orderContext, orderWeight, percent, transitionLabels, transitions } from "@/lib/operations";
import { routeFeasible } from "@/lib/routing";
import { useOperations } from "@/store/operations";
import { useInterface } from "@/store/interface";
import { orderStatuses, type OrderStatus } from "@/types/operations";
import { contains, SummaryStrip, Timeline, useWorkspaceFocus } from "./shared";

function lifecycleProgress(status: OrderStatus) {
  const stage = ["Delayed", "Replanning required", "Blocked"].includes(status) ? "In transit" : status;
  return percent(orderStatuses.indexOf(stage), orderStatuses.indexOf("Delivered"));
}

export function Orders() {
  const params = useSearchParams();
  const scenario = useOperations(state => state.scenario);
  const operationId = useOperations(state => state.preferences.operationId);
  const change = useOperations(state => state.changeOrder);
  const notify = useOperations(state => state.notify);
  const edit = useInterface(state => state.edit);
  const focus = useWorkspaceFocus("/operations");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatus] = useState<string | null>(null);
  const status = statusFilter ?? params.get("status") ?? "";
  const [vehicle, setVehicle] = useState("");
  const [routeId, setRoute] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<OrderStatus>();
  const counts = metrics(scenario, operationId);
  const selected = scenario.orders.find(entry => entry.id === focus.id);
  const detail = selected && orderContext(scenario, selected);
  const shown = scenario.orders.filter(order => {
    const context = orderContext(scenario, order);
    return contains(query, order.id, context.camp?.name, context.supplier?.name, context.vehicle?.id, context.incident?.name) && (!status || order.status === status);
  });
  const availableVehicles = scenario.vehicles.filter(entry => ["Available", "Delivered"].includes(entry.status) && selected && entry.capacity >= orderWeight(selected) &&
    (entry.type !== "Ambulance" || selected.items.every(item => ["medicine", "first-aid"].includes(item.resource))));
  const assignedRoute = scenario.routes.find(route => route.id === selected?.routeId);
  const candidateRoutes = scenario.routes.filter(route => route.supplierId === detail?.supplier?.id && route.campId === detail?.camp?.id && routeFeasible(route, scenario.restrictions));
  const suggestedVehicle = availableVehicles.find(entry => entry.id === selected?.suggestedVehicleId)?.id;
  function close() { setError(""); setVehicle(""); setRoute(""); setConfirmation(undefined); focus.close(); }
  async function advance(next: OrderStatus) {
    if (!selected || saving) return;
    if ((next === "Cancelled" || next === "Dispatched" || next === "Approved" && selected.reviewNote) && confirmation !== next) { setConfirmation(next); return; }
    setSaving(true);
    const result = await change(selected.id, next, vehicle || suggestedVehicle, next === "Assigned" ? routeId || undefined : undefined, next === "Approved" && confirmation === "Approved");
    setSaving(false);
    if (!result.ok) { setError(result.message); return; }
    setError(""); setConfirmation(undefined); notify(result.message);
  }
  return <>
    <PageHeader title="Relief Operations" description="Create relief orders, reserve stock after approval, and track delivery milestones." action={
      <Button variant="primary" onClick={() => edit({ kind: "order" })}><Plus size={16} /> Draft relief order</Button>} />
    <SummaryStrip items={[{ label: "Total relief orders", value: scenario.orders.length }, { label: "Pending approval", value: counts.pending.length }, { label: "Deliveries in progress", value: counts.transit.length }, { label: "Delivered", value: counts.delivered.length }]} />
    <div className="notice workspace-panel"><ShieldCheck size={18} /><span><strong>Human approval required</strong> · Approval reserves stock. A separate operator action dispatches a simulated delivery.</span></div>
    <Panel title="Relief order register">
      <div className="filter-bar"><SearchBox value={query} onChange={setQuery} placeholder="Search order, camp, supplier, or vehicle…" />
        <Filter label="All order statuses" value={status} onChange={setStatus} values={orderStatuses} /></div>
      <DataTable headers={["Order ID", "Destination / incident", "Supplier", "Vehicle", "Priority", "Status", "ETA", "Progress"]} empty={!shown.length}>
        {shown.map(order => { const context = orderContext(scenario, order); return <tr key={order.id}>
          <td><button className="record-link mono" type="button" onClick={() => focus.open(order.id)}>{order.id}</button></td>
          <td><strong>{context.camp?.name}</strong><small>{context.incident?.name}</small></td><td>{context.supplier?.name}</td><td className="mono">{context.vehicle?.id ?? "—"}</td>
          <td><Badge>{order.priority}</Badge></td><td><Badge dot>{order.status}</Badge></td><td>{order.etaMinutes} min</td>
          <td>{order.status === "Cancelled" ? "—" : <div className="table-progress"><Progress label={`${order.id} lifecycle progress`} value={lifecycleProgress(order.status)} /><span>{lifecycleProgress(order.status)}%</span></div>}</td>
        </tr>; })}
      </DataTable>
    </Panel>
    <Modal open={!!selected} onClose={close} title={selected?.id ?? "Relief order"} description={detail?.camp?.name} drawer>
      {selected && detail && <div className="dialog-body detail-body">
        <div className="inline-actions"><Badge>{selected.priority}</Badge><Badge dot>{selected.status}</Badge><Badge tone="amber">Demonstration</Badge></div>
        <Details><Detail label="Incident">{detail.incident?.name}</Detail><Detail label="Relief destination">{detail.camp?.name}</Detail>
          <Detail label="Supplier">{detail.supplier?.name}</Detail><Detail label="Assigned vehicle">{detail.vehicle?.id ?? "Unassigned"}</Detail>
          <Detail label="Estimated delivery time">{selected.etaMinutes} min</Detail><Detail label="Estimated payload">{formatNumber(Math.ceil(orderWeight(selected)))} kg</Detail>
          <Detail label="Assigned corridor">{assignedRoute ? <>{assignedRoute.name} <Badge>{assignedRoute.status}</Badge></> : "Route calculated at assignment"}</Detail>
          <Detail label="Warehouse stock">{selected.stockIssued ? "Issued at dispatch" : ["Approved", "Assigned", "Blocked", "Replanning required"].includes(selected.status) ? "Reserved for order" : "Approval required to reserve"}</Detail>
        </Details>
        <section><h3>Order resources</h3><ul className="plain-list">{selected.items.map(item => <li key={item.resource}>{getResource(item.resource).name}<small>{formatNumber(item.quantity)} {getResource(item.resource).unit}</small></li>)}</ul></section>
        <section><h3>Operational timeline</h3><Timeline events={selected.history} /></section>
        {transitions[selected.status].includes("Assigned") && <div className="form-grid"><Field label="Vehicle assignment"><Select value={vehicle || suggestedVehicle || ""} onChange={event => setVehicle(event.target.value)}>
          <option value="">Choose a vehicle with sufficient capacity</option>{availableVehicles.map(entry => <option key={entry.id} value={entry.id}>{entry.id} · {entry.type} · {entry.capacity} kg</option>)}
        </Select></Field><Field label="Simulated corridor"><Select value={routeId} onChange={event => setRoute(event.target.value)}>
          <option value="">Choose a feasible route automatically</option>{candidateRoutes.map(route => <option value={route.id} key={route.id}>{route.name} · {route.minutes} min</option>)}
        </Select></Field></div>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {selected.reviewNote && <p className="notice"><strong>AI review</strong> {selected.reviewNote}</p>}
        {confirmation && <p className="notice">{confirmation === "Approved" ? "Acknowledge the recommendation before reserving supplies." : confirmation === "Dispatched" ? "Confirm simulated dispatch for this approved and assigned order." : "Confirm cancellation. Remaining stock reservations will be released."}</p>}
        <div className="dialog-actions">
          {selected.status === "Draft" && <Button onClick={() => { const id = selected.id; close(); edit({ kind: "order", id }); }}>Edit draft</Button>}
          {["Blocked", "Replanning required"].includes(selected.status) && <Button onClick={() => { close(); useInterface.getState().showSimulation(true); }}>Review diversion</Button>}
          {transitions[selected.status].filter(next => !selected.stockIssued || next !== "Cancelled").map(next => <Button key={next} variant={next === "Cancelled" ? "danger" : "primary"} onClick={() => void advance(next)} disabled={saving || (next === "Assigned" && !vehicle && !suggestedVehicle)}>
          {next === "Delivered" && <PackageCheck size={15} />}{confirmation === next ? next === "Approved" ? "Acknowledge and approve" : next === "Cancelled" ? selected.status === "Pending approval" ? "Confirm rejection" : "Confirm cancellation" : "Confirm dispatch"
            : next === "Cancelled" && selected.status === "Pending approval" ? "Reject proposal" : transitionLabels[next]}
        </Button>)}</div>
      </div>}
    </Modal>
  </>;
}
