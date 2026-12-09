"use client";

import { AlertTriangle, CheckCircle2, ClipboardCheck, GitBranch, Plus, ShieldCheck, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, ConfirmDialog, DataTable, Filter, HelpHint, PageHeader, Panel, Progress, SearchBox } from "@/components/ui/primitives";
import { formatNumber, getResource, metrics, orderContext, orderWeight, percent } from "@/lib/operations";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { orderStatuses, type OrderStatus, type ReliefOrder } from "@/types/operations";
import { OrderDetailModal, summarizeOrderPlainEnglish } from "./order-detail";
import { contains, SummaryStrip, useWorkspaceFocus } from "./shared";

function lifecycleProgress(status: OrderStatus) {
  const stage = ["Delayed", "Replanning required", "Blocked"].includes(status) ? "In transit" : status;
  return percent(orderStatuses.indexOf(stage), orderStatuses.indexOf("Delivered"));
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
  const [saving, setSaving] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [approveAllOpen, setApproveAllOpen] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);

  const counts = metrics(scenario, operationId);
  const pendingOrders = scenario.orders.filter(order => order.status === "Pending approval");
  const replanOrders = scenario.orders.filter(order => ["Replanning required", "Blocked"].includes(order.status));
  const readyOrders = scenario.orders.filter(order => ["Approved", "Assigned"].includes(order.status));

  const selected = scenario.orders.find(entry => entry.id === focusedId);
  const shown = scenario.orders.filter(order => {
    const context = orderContext(scenario, order);
    return contains(query, order.id, context.camp?.name, context.supplier?.name, context.vehicle?.id, context.incident?.name) && (!status || order.status === status);
  });

  function close() { focus.close(); legacyFocus.close(); }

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
      <DataTable caption="All relief orders and execution lifecycle progress" headers={["Order ID", "Delivery summary", "Supplier", "Vehicle", "Priority", "Status", "ETA", "Progress", ""]} empty={!shown.length}>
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

    <OrderDetailModal selected={selected} scenario={scenario} onClose={close} />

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
