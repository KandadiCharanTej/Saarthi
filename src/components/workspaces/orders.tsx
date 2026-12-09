"use client";

import { PackageCheck, Plus, ShieldCheck } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, DataTable, Detail, Details, Field, Filter, Modal, PageHeader, Panel, Progress, SearchBox, Select } from "@/components/ui/primitives";
import { formatNumber, getResource, metrics, orderContext, orderWeight, transitionLabels, transitions } from "@/lib/operations";
import { useOperations } from "@/store/operations";
import { useInterface } from "@/store/interface";
import { orderStatuses, type OrderStatus } from "@/types/operations";
import { contains, SummaryStrip, Timeline, useWorkspaceFocus } from "./shared";

const journey: Partial<Record<OrderStatus, number>> = { Draft: 0, "Pending approval": 12, Approved: 26, Assigned: 42, Dispatched: 60, "In transit": 80, Delivered: 100 };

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
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<OrderStatus>();
  const counts = metrics(scenario, operationId);
  const selected = scenario.orders.find(entry => entry.id === focus.id);
  const detail = selected && orderContext(scenario, selected);
  const shown = scenario.orders.filter(order => {
    const context = orderContext(scenario, order);
    return contains(query, order.id, context.camp?.name, context.supplier?.name, context.vehicle?.id, context.incident?.name) && (!status || order.status === status);
  });
  const availableVehicles = scenario.vehicles.filter(entry => ["Available", "Delivered"].includes(entry.status) && selected && entry.capacity >= orderWeight(selected));
  function close() { setError(""); setVehicle(""); setConfirmation(undefined); focus.close(); }
  function advance(next: OrderStatus) {
    if (!selected) return;
    if ((next === "Cancelled" || next === "Dispatched") && confirmation !== next) { setConfirmation(next); return; }
    const result = change(selected.id, next, vehicle);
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
          <td>{journey[order.status] === undefined ? "—" : <div className="table-progress"><Progress label={`${order.id} lifecycle progress`} value={journey[order.status] ?? 0} /><span>{journey[order.status]}%</span></div>}</td>
        </tr>; })}
      </DataTable>
    </Panel>
    <Modal open={!!selected} onClose={close} title={selected?.id ?? "Relief order"} description={detail?.camp?.name} drawer>
      {selected && detail && <div className="dialog-body detail-body">
        <div className="inline-actions"><Badge>{selected.priority}</Badge><Badge dot>{selected.status}</Badge><Badge tone="amber">Demonstration</Badge></div>
        <Details><Detail label="Incident">{detail.incident?.name}</Detail><Detail label="Relief destination">{detail.camp?.name}</Detail>
          <Detail label="Supplier">{detail.supplier?.name}</Detail><Detail label="Assigned vehicle">{detail.vehicle?.id ?? "Unassigned"}</Detail>
          <Detail label="Estimated delivery time">{selected.etaMinutes} min</Detail><Detail label="Estimated payload">{formatNumber(Math.ceil(orderWeight(selected)))} kg</Detail></Details>
        <section><h3>Order resources</h3><ul className="plain-list">{selected.items.map(item => <li key={item.resource}>{getResource(item.resource).name}<small>{formatNumber(item.quantity)} {getResource(item.resource).unit}</small></li>)}</ul></section>
        <section><h3>Operational timeline</h3><Timeline events={selected.history} /></section>
        {transitions[selected.status].includes("Assigned") && <Field label="Vehicle assignment"><Select value={vehicle} onChange={event => setVehicle(event.target.value)}>
          <option value="">Choose a vehicle with sufficient capacity</option>{availableVehicles.map(entry => <option key={entry.id} value={entry.id}>{entry.id} · {entry.type} · {entry.capacity} kg</option>)}
        </Select></Field>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {confirmation && <p className="notice">{confirmation === "Dispatched" ? "Confirm simulated dispatch for this approved and assigned order." : "Confirm cancellation. Remaining stock reservations will be released."}</p>}
        <div className="dialog-actions">{transitions[selected.status].map(next => <Button key={next} variant={next === "Cancelled" ? "danger" : "primary"} onClick={() => advance(next)} disabled={next === "Assigned" && !vehicle}>
          {next === "Delivered" && <PackageCheck size={15} />}{confirmation === next ? next === "Cancelled" ? "Confirm cancellation" : "Confirm dispatch" : transitionLabels[next]}
        </Button>)}</div>
      </div>}
    </Modal>
  </>;
}
