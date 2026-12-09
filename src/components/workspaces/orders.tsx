"use client";

import { AlertTriangle, CheckCircle2, ClipboardCheck, GitBranch, PackageCheck, Plus, ShieldCheck, Truck, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, ConfirmDialog, DataTable, Detail, Details, Field, Filter, HelpHint, Modal, PageHeader, Panel, Progress, SearchBox, Select } from "@/components/ui/primitives";
import { formatNumber, getResource, metrics, orderContext, orderWeight, percent, transitionLabels, transitions } from "@/lib/operations";
import { routeFeasible } from "@/lib/routing";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { orderStatuses, type OrderStatus, type ReliefOrder } from "@/types/operations";
import { contains, SummaryStrip, Timeline, useWorkspaceFocus } from "./shared";

function lifecycleProgress(status: OrderStatus) {
  const stage = ["Delayed", "Replanning required", "Blocked"].includes(status) ? "In transit" : status;
  return percent(orderStatuses.indexOf(stage), orderStatuses.indexOf("Delivered"));
}

function summarizeOrderPlainEnglish(order: ReliefOrder, scenario: ReturnType<typeof useOperations.getState>["scenario"]) {
  const ctx = orderContext(scenario, order);
  const itemsText = order.items.map(item => {
    const res = getResource(item.resource);
    return `${formatNumber(item.quantity)} ${res.unit} of ${res.name.toLowerCase()}`;
  }).join(" and ");
  const vehicleName = order.vehicleId ?? order.suggestedVehicleId;
  return `Deliver ${itemsText} from ${ctx.supplier?.name ?? order.supplierId} to ${ctx.camp?.name ?? "relief camp"}${vehicleName ? ` using ${vehicleName}` : ""} (${order.etaMinutes} min simulated route).`;
}

export function Orders() {
  const params = useSearchParams();
  const router = useRouter();
  const scenario = useOperations(state => state.scenario);
  const operationId = useOperations(state => state.preferences.operationId);
  const change = useOperations(state => state.changeOrder);
  const runSwarm = useOperations(state => state.runSwarm);
  const notify = useOperations(state => state.notify);
  const edit = useInterface(state => state.edit);
  const focus = useWorkspaceFocus("/plans");
  const legacyFocus = useWorkspaceFocus("/operations");
  const focusedId = focus.id ?? legacyFocus.id;

  const [query, setQuery] = useState("");
  const [statusFilter, setStatus] = useState<string | null>(null);
  const status = statusFilter ?? params.get("status") ?? "";
  const [vehicle, setVehicle] = useState("");
  const [routeId, setRoute] = useState("");
  const [saving, setSaving] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<OrderStatus>();
  const [approveAllOpen, setApproveAllOpen] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);

  const counts = metrics(scenario, operationId);
  const pendingOrders = scenario.orders.filter(order => order.status === "Pending approval");
  const replanOrders = scenario.orders.filter(order => ["Replanning required", "Blocked"].includes(order.status));
  const readyOrders = scenario.orders.filter(order => ["Approved", "Assigned"].includes(order.status));

  const selected = scenario.orders.find(entry => entry.id === focusedId);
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

  function close() { setError(""); setVehicle(""); setRoute(""); setConfirmation(undefined); focus.close(); legacyFocus.close(); }

  async function advance(next: OrderStatus) {
    if (!selected || saving) return;
    if ((next === "Cancelled" || next === "Dispatched" || (next === "Approved" && selected.reviewNote)) && confirmation !== next) {
      setConfirmation(next);
      return;
    }
    setSaving(true);
    const result = await change(selected.id, next, vehicle || suggestedVehicle, next === "Assigned" ? routeId || undefined : undefined, next === "Approved" && confirmation === "Approved");
    setSaving(false);
    if (!result.ok) { setError(result.message); return; }
    setError(""); setConfirmation(undefined); notify(result.message);
  }

  async function approveSingle(order: ReliefOrder) {
    setSaving(true);
    const res = await change(order.id, "Approved", undefined, undefined, Boolean(order.reviewNote));
    setSaving(false);
    notify(res.message);
  }

  async function rejectSingle(order: ReliefOrder) {
    setSaving(true);
    const res = await change(order.id, "Cancelled");
    setSaving(false);
    notify(res.message);
  }

  async function approveAllPending() {
    setBatchBusy(true);
    let approved = 0;
    for (const order of pendingOrders) {
      const res = await change(order.id, "Approved", undefined, undefined, Boolean(order.reviewNote));
      if (res.ok) approved++;
    }
    setBatchBusy(false);
    setApproveAllOpen(false);
    notify(approved ? `Approved ${approved} proposed relief ${approved === 1 ? "order" : "orders"} and reserved stock.` : "No eligible proposals could be approved.");
  }

  return <>
    <PageHeader
      title="Response Plans"
      description="Review AI-proposed relief deliveries, approve stock reservations, assign vehicles, and confirm dispatch."
      action={<>
        <Button disabled={planning} title="Run the 7 AI specialists to propose new relief deliveries from open requests" onClick={async () => { setPlanning(true); await runSwarm(operationId); setPlanning(false); router.push("/ai"); }}>
          <Zap size={15} /> {planning ? "Analysing…" : "Generate Response Plan"}
        </Button>
        <Button variant="primary" title="Manually create a draft relief order for a specific camp and supplier" onClick={() => edit({ kind: "order" })}><Plus size={15} /> Draft manual order</Button>
      </>}
    />

    <SummaryStrip items={[
      { label: "Awaiting approval", value: pendingOrders.length, detail: "Requires operator review" },
      { label: "Ready for dispatch", value: readyOrders.length, detail: "Stock reserved" },
      { label: "In transit", value: counts.transit.length, detail: "Simulated GPS active" },
      { label: "Delivered", value: counts.delivered.length, detail: `${counts.fulfilment}% total demand met` },
    ]} />

    <div className="notice workspace-panel">
      <ShieldCheck size={18} />
      <div>
        <strong>Human-in-the-loop approval</strong>
        <p>Approving a proposed order reserves warehouse stock for that camp. Dispatching is a separate confirmation step that issues stock once and starts simulated vehicle tracking.</p>
      </div>
    </div>

    {replanOrders.length > 0 && (
      <div className="notice warning-notice workspace-panel">
        <AlertTriangle size={18} />
        <div style={{ flex: 1 }}>
          <strong>{replanOrders.length} active {replanOrders.length === 1 ? "delivery requires" : "deliveries require"} replanning</strong>
          <p>A road restriction or vehicle issue impacted an active shipment. Open Crisis Simulator to review and approve the revised route.</p>
        </div>
        <Link href="/simulator" className="button button-primary">Review replanning</Link>
      </div>
    )}

    <Panel
      className="workspace-panel"
      title={<><ClipboardCheck size={17} /> Proposed Response Plan Queue</>}
      subtitle="Clear delivery proposals ready for operator approval, rejection, or replanning"
      action={pendingOrders.length > 0 && (
        <div className="inline-actions">
          <HelpHint label="What happens when I approve?" text="Approving reserves the specified quantities at the supplier warehouse so no other order can claim them, and enables vehicle assignment and dispatch." />
          <Button variant="success" onClick={() => setApproveAllOpen(true)}><CheckCircle2 size={15} /> Approve All Pending ({pendingOrders.length})</Button>
        </div>
      )}
    >
      <div className="panel-content" data-tour="plans-queue">
        {pendingOrders.length > 0 ? <div className="plan-cards">
          {pendingOrders.map(order => {
            const ctx = orderContext(scenario, order);
            const route = scenario.routes.find(r => r.id === order.routeId);
            return <article key={order.id} className="plan-card">
              <div className="plan-card-top">
                <div className="inline-actions">
                  <span className="mono" style={{ fontWeight: 650 }}>{order.id}</span>
                  <Badge>{order.priority}</Badge>
                  <Badge dot>{order.status}</Badge>
                </div>
                <span className="muted" style={{ fontSize: 12 }}>Payload: {formatNumber(Math.ceil(orderWeight(order)))} kg · ETA {order.etaMinutes} min</span>
              </div>
              <p className="plan-sentence">{summarizeOrderPlainEnglish(order, scenario)}</p>
              <div className="plan-meta-row">
                <span><strong>Destination:</strong> {ctx.camp?.name ?? "—"}</span>
                <span><strong>Supplier:</strong> {ctx.supplier?.name ?? "—"}</span>
                <span><strong>Suggested vehicle:</strong> {order.suggestedVehicleId ?? "Select at assignment"}</span>
                <span><strong>Route:</strong> {route ? `${route.name} (${route.status})` : "Auto-selected at assignment"}</span>
              </div>
              {order.reviewNote && <div className="notice warning-notice"><strong>AI Flagged for Review:</strong> {order.reviewNote}</div>}
              <div className="plan-actions">
                <Button variant="primary" title="Approve this proposal and reserve stock at the supplier warehouse" disabled={saving} onClick={() => void approveSingle(order)}>
                  <CheckCircle2 size={14} /> {order.reviewNote ? "Acknowledge & Approve" : "Approve Plan"}
                </Button>
                <Button variant="danger" disabled={saving} onClick={() => void rejectSingle(order)}>Reject</Button>
                <Button onClick={() => focus.open(order.id)}>Inspect details</Button>
                <Link href="/simulator" className="button button-ghost"><GitBranch size={14} /> Test disruption / replan</Link>
              </div>
            </article>;
          })}
        </div> : <p className="muted" style={{ margin: 0 }}>
          No proposals are currently awaiting approval.{" "}
          {readyOrders.length > 0 ? `${readyOrders.length} approved orders are ready to assign/dispatch in the register below.` : "Click Generate Response Plan to create new delivery proposals from open requests."}
        </p>}
      </div>
    </Panel>

    <Panel title="All Relief Orders & Execution Status" subtitle="Click any order ID to assign a vehicle, confirm simulated dispatch, or mark delivery complete">
      <div className="filter-bar">
        <SearchBox value={query} onChange={setQuery} placeholder="Search order ID, camp, supplier, or vehicle…" />
        <Filter label="All order statuses" value={status} onChange={setStatus} values={orderStatuses} />
      </div>
      <DataTable headers={["Order ID", "Delivery summary", "Supplier", "Vehicle", "Priority", "Status", "ETA", "Progress", ""]} empty={!shown.length}>
        {shown.map(order => {
          const context = orderContext(scenario, order);
          return <tr key={order.id}>
            <td><button className="record-link mono" type="button" onClick={() => focus.open(order.id)}>{order.id}</button></td>
            <td><strong>{context.camp?.name}</strong><small>{order.items.map(i => `${formatNumber(i.quantity)} ${getResource(i.resource).unit} ${getResource(i.resource).name.toLowerCase()}`).join(", ")}</small></td>
            <td>{context.supplier?.name}</td>
            <td className="mono">{context.vehicle?.id ?? order.suggestedVehicleId ?? "—"}</td>
            <td><Badge>{order.priority}</Badge></td>
            <td><Badge dot>{order.status}</Badge></td>
            <td>{order.etaMinutes} min</td>
            <td>{order.status === "Cancelled" ? "—" : <div className="table-progress"><Progress label={`${order.id} progress`} value={lifecycleProgress(order.status)} /><span>{lifecycleProgress(order.status)}%</span></div>}</td>
            <td><Button onClick={() => focus.open(order.id)}>{order.status === "Approved" || order.status === "Assigned" ? "Dispatch" : order.status === "In transit" ? "Update" : "Open"}</Button></td>
          </tr>;
        })}
      </DataTable>
    </Panel>

    <Modal open={!!selected} onClose={close} title={selected?.id ?? "Relief order"} description={detail?.camp?.name} drawer>
      {selected && detail && <div className="dialog-body detail-body">
        <div className="inline-actions"><Badge>{selected.priority}</Badge><Badge dot>{selected.status}</Badge><Badge tone="amber">Simulated exercise</Badge></div>
        <p className="plan-sentence">{summarizeOrderPlainEnglish(selected, scenario)}</p>
        <Details>
          <Detail label="Emergency">{detail.incident?.name}</Detail>
          <Detail label="Relief camp">{detail.camp?.name}</Detail>
          <Detail label="Supplier">{detail.supplier?.name}</Detail>
          <Detail label="Assigned vehicle">{detail.vehicle?.id ?? selected.suggestedVehicleId ?? "Unassigned"}</Detail>
          <Detail label="Estimated transit">{selected.etaMinutes} min</Detail>
          <Detail label="Total payload">{formatNumber(Math.ceil(orderWeight(selected)))} kg</Detail>
          <Detail label="Route">{assignedRoute ? <>{assignedRoute.name} <Badge>{assignedRoute.status}</Badge></> : "Selected at vehicle assignment"}</Detail>
          <Detail label="Stock status">{selected.stockIssued ? "Issued at dispatch" : ["Approved", "Assigned", "Blocked", "Replanning required"].includes(selected.status) ? "Reserved for this order" : "Approval required to reserve"}</Detail>
        </Details>
        <section>
          <h3>Supplies included</h3>
          <ul className="plain-list">{selected.items.map(item => <li key={item.resource}>{getResource(item.resource).name}<small>{formatNumber(item.quantity)} {getResource(item.resource).unit}</small></li>)}</ul>
        </section>
        {transitions[selected.status].includes("Assigned") && <div className="form-grid">
          <Field label="Assign compatible vehicle"><Select value={vehicle || suggestedVehicle || ""} onChange={event => setVehicle(event.target.value)}>
            <option value="">Choose a vehicle with sufficient capacity</option>{availableVehicles.map(entry => <option key={entry.id} value={entry.id}>{entry.id} · {entry.type} · {entry.capacity} kg</option>)}
          </Select></Field>
          <Field label="Delivery route"><Select value={routeId} onChange={event => setRoute(event.target.value)}>
            <option value="">Choose feasible route automatically</option>{candidateRoutes.map(route => <option value={route.id} key={route.id}>{route.name} · {route.minutes} min</option>)}
          </Select></Field>
        </div>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {selected.reviewNote && <p className="notice warning-notice"><strong>AI Review Note:</strong> {selected.reviewNote}</p>}
        {confirmation && <p className="notice warning-notice">
          {confirmation === "Approved"
            ? "Acknowledge the AI recommendation and reserve warehouse supplies."
            : confirmation === "Dispatched"
              ? "Confirm simulated dispatch. Reserved warehouse stock will be issued once and GPS tracking can begin."
              : "Confirm cancellation. Any unused stock reservations will be released back to available inventory."}
        </p>}
        <div className="dialog-actions">
          {selected.status === "Draft" && <Button onClick={() => { const id = selected.id; close(); edit({ kind: "order", id }); }}>Edit draft</Button>}
          {["Blocked", "Replanning required"].includes(selected.status) && <Button variant="primary" onClick={() => { close(); router.push("/simulator"); }}><GitBranch size={15} /> Review diversion</Button>}
          {transitions[selected.status].filter(next => !selected.stockIssued || next !== "Cancelled").map(next => <Button
            key={next}
            variant={next === "Cancelled" ? "danger" : "primary"}
            onClick={() => void advance(next)}
            disabled={saving || (next === "Assigned" && !vehicle && !suggestedVehicle)}
          >
            {next === "Delivered" && <PackageCheck size={15} />}
            {next === "Assigned" && <Truck size={15} />}
            {confirmation === next
              ? next === "Approved" ? "Acknowledge and approve"
                : next === "Cancelled" ? (selected.status === "Pending approval" ? "Confirm rejection" : "Confirm cancellation")
                : "Confirm simulated dispatch"
              : next === "Cancelled" && selected.status === "Pending approval" ? "Reject proposal" : transitionLabels[next]}
          </Button>)}
        </div>
        <section>
          <h3>Order timeline</h3>
          <Timeline events={selected.history} />
        </section>
      </div>}
    </Modal>

    <ConfirmDialog
      open={approveAllOpen}
      onClose={() => setApproveAllOpen(false)}
      title={`Approve all ${pendingOrders.length} pending proposals?`}
      description="Confirm the proposed simulated relief operation after reviewing supplier and vehicle assignments."
      consequence="Reserves the requested supplies at each assigned warehouse and moves these orders into the Ready for Vehicle Assignment stage."
      confirmLabel={`Approve ${pendingOrders.length} orders`}
      variant="success"
      busy={batchBusy}
      onConfirm={approveAllPending}
    />
  </>;
}
