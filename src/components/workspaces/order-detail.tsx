"use client";

import { GitBranch, PackageCheck, Truck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Detail, Details, Field, Modal, Select } from "@/components/ui/primitives";
import { formatNumber, getResource, orderContext, orderWeight, transitionLabels, transitions } from "@/lib/operations";
import { routeFeasible } from "@/lib/routing";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import type { OrderStatus, ReliefOrder, Scenario } from "@/types/operations";
import { Timeline } from "./shared";

export function summarizeOrderPlainEnglish(order: ReliefOrder, scenario: Scenario) {
  const ctx = orderContext(scenario, order);
  const itemsText = order.items.map(item => {
    const res = getResource(item.resource);
    return `${formatNumber(item.quantity)} ${res.unit} of ${res.name.toLowerCase()}`;
  }).join(" and ");
  const vehicleName = order.vehicleId ?? order.suggestedVehicleId;
  return `Deliver ${itemsText} from ${ctx.supplier?.name ?? order.supplierId} to ${ctx.camp?.name ?? "relief camp"}${vehicleName ? ` using ${vehicleName}` : ""} (${order.etaMinutes} min simulated route).`;
}

export function OrderDetailModal({ selected, scenario, onClose }: {
  selected?: ReliefOrder;
  scenario: Scenario;
  onClose: () => void;
}) {
  const router = useRouter();
  const change = useOperations(state => state.changeOrder);
  const notify = useOperations(state => state.notify);
  const edit = useInterface(state => state.edit);

  const [vehicle, setVehicle] = useState("");
  const [routeId, setRoute] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<OrderStatus>();

  const detail = selected && orderContext(scenario, selected);
  const availableVehicles = scenario.vehicles.filter(entry =>
    ["Available", "Delivered"].includes(entry.status) && selected && entry.capacity >= orderWeight(selected) &&
    (entry.type !== "Ambulance" || selected.items.every(item => ["medicine", "first-aid"].includes(item.resource))),
  );
  const assignedRoute = scenario.routes.find(route => route.id === selected?.routeId);
  const candidateRoutes = scenario.routes.filter(route =>
    route.supplierId === detail?.supplier?.id && route.campId === detail?.camp?.id && routeFeasible(route, scenario.restrictions),
  );
  const suggestedVehicle = availableVehicles.find(entry => entry.id === selected?.suggestedVehicleId)?.id;

  function handleClose() {
    setError("");
    setVehicle("");
    setRoute("");
    setConfirmation(undefined);
    onClose();
  }

  async function advance(next: OrderStatus) {
    if (!selected || saving) return;
    if ((next === "Cancelled" || next === "Dispatched" || (next === "Approved" && selected.reviewNote)) && confirmation !== next) {
      setConfirmation(next);
      return;
    }
    setSaving(true);
    const result = await change(
      selected.id, next, vehicle || suggestedVehicle,
      next === "Assigned" ? routeId || undefined : undefined,
      next === "Approved" && confirmation === "Approved",
    );
    setSaving(false);
    if (!result.ok) { setError(result.message); return; }
    setError("");
    setConfirmation(undefined);
    notify(result.message);
  }

  return <Modal open={!!selected} onClose={handleClose} title={selected?.id ?? "Relief order"} description={detail?.camp?.name} drawer>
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
        {selected.status === "Draft" && <Button onClick={() => { const id = selected.id; handleClose(); edit({ kind: "order", id }); }}>Edit draft</Button>}
        {["Blocked", "Replanning required"].includes(selected.status) && <Button variant="primary" onClick={() => { handleClose(); router.push("/simulator"); }}><GitBranch size={15} /> Review diversion</Button>}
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
  </Modal>;
}
