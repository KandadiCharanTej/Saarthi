import { getResource, orderContext, orderWeight, requestLevels, reserveStatuses, stockLevels, transitions } from "@/lib/operations";
import { rankVehicles } from "@/lib/planning";
import { bestRoute, routeFeasible } from "@/lib/routing";
import { addAlert, newAlert } from "@/lib/simulation";
import { elapsedTime } from "@/lib/tracking";
import type { DeliveryRoute, OrderStatus, ReliefOrder, Scenario, VehicleStatus } from "@/types/operations";
import type { Result } from "./commands";

type OrderChange = { scenario: Scenario; result: Result };
const timestamp = () => new Date().toISOString();
export function orderRef(scenario: Scenario, order: ReliefOrder) {
  const { request, camp, supplier } = orderContext(scenario, order);
  return { request, camp, supplier };
}

export function changeOrderState(scenario: Scenario, id: string, status: OrderStatus, options: { vehicleId?: string; routeId?: string; acknowledgeReview?: boolean } = {}): OrderChange {
  const fail = (message: string): OrderChange => ({ scenario, result: { ok: false, message } });
  const order = scenario.orders.find(entry => entry.id === id);
  if (!order) return fail("Relief order does not exist.");
  if (!transitions[order.status].includes(status)) return fail(`${order.status} cannot transition to ${status}.`);
  const { request, camp, supplier, incident } = orderContext(scenario, order);
  if (!request || !camp || !supplier) return fail("The order is missing a linked request, destination, or supplier.");
  const eligible = supplier.available && supplier.access !== "Closed" && camp.access !== "Closed";
  if (["Approved", "Assigned", "Dispatched"].includes(status) &&
    (!eligible || !incident || ["Closed", "Contained"].includes(incident.status))) return fail("The incident, warehouse, or destination is unavailable for new dispatch.");
  if (status === "Approved") {
    if (order.reviewNote && !options.acknowledgeReview) return fail("Read and acknowledge the AI review before approving this proposal.");
    for (const item of order.items) {
      const demand = requestLevels(scenario, request.id, item.resource, id);
      if (item.quantity > demand.remaining - demand.reserved) return fail("Other orders already cover some of the requested units.");
      if (item.quantity > stockLevels(scenario, supplier.id, item.resource).available) return fail(`Insufficient unreserved ${getResource(item.resource).name.toLowerCase()} at the selected warehouse.`);
    }
  }
  let route: DeliveryRoute | undefined = scenario.routes.find(entry => entry.id === (options.routeId ?? order.routeId));
  const validRoute = (entry?: DeliveryRoute) => !!entry && entry.supplierId === supplier.id && entry.campId === camp.id && routeFeasible(entry, scenario.restrictions);
  const vehicleId = status === "Assigned" ? options.vehicleId ?? order.suggestedVehicleId : order.vehicleId;
  const vehicle = scenario.vehicles.find(entry => entry.id === vehicleId);
  if (options.routeId && status !== "Assigned") return fail("Select a route when assigning the order or through replanning.");
  if (status === "Assigned") {
    if (options.routeId && !validRoute(route)) return fail("The selected route is not feasible for this warehouse and camp.");
    if (!validRoute(route)) route = bestRoute(scenario, supplier.id, camp.id);
    if (!route) return fail("No feasible simulated route. Review restrictions and try replanning.");
    if (!vehicle || !rankVehicles(scenario, supplier.id, order.items, route).some(candidate => candidate.vehicle.id === vehicle.id)) {
      return fail(`Choose a compatible and uncommitted vehicle with at least ${Math.ceil(orderWeight(order))} kg payload capacity.`);
    }
  }
  if (status === "Dispatched") {
    if (order.stockIssued) return fail("Inventory was already issued for this order.");
    if (!vehicle || vehicle.status !== "Assigned" || orderWeight(order) > vehicle.capacity || !validRoute(route)) {
      return fail("Dispatch requires a suitable assigned vehicle and a feasible simulated route.");
    }
    if (order.items.some(item => {
      const stock = stockLevels(scenario, supplier.id, item.resource);
      return item.quantity > stock.total || item.quantity > stock.reserved;
    })) return fail("The order is missing an inventory reservation.");
  }
  if (["In transit", "Delivered", "Delayed"].includes(status)) {
    if (!order.stockIssued || !vehicle || vehicle.status !== "In transit") return fail("An active dispatched vehicle is required.");
    if (status !== "Delayed" && !validRoute(route)) return fail("The current route is blocked. Approve a feasible diversion before continuing.");
  }
  if (status === "Cancelled" && order.stockIssued) return fail("Stock has been issued. Recover the shipment through replanning before closing it.");

  const time = timestamp();
  const progress = status === "Delivered" ? 100 : status === "Dispatched" ? 0 : order.progress;
  const details = status === "Assigned" && route && vehicle ? `${vehicle.id} · ${orderWeight(order).toFixed(1)} kg · ${route.name}, ${route.minutes} min simulated`
    : status === "Dispatched" ? "Human-confirmed simulated dispatch. Reserved stock issued once."
    : status === "Approved" ? (order.reviewNote ? "Operator acknowledged the AI review, approved the order, and reserved inventory." : "Human approval recorded and inventory reserved.")
    : status === "Cancelled" ? "Order cancelled and unused stock reservations released."
    : "Demonstration update by operator";
  const event = { id: crypto.randomUUID(), title: status, detail: details, time, severity: order.priority, source: "operator" as const, entityId: id,
    previous: order.status, next: status, category: "order.status", workflowId: order.workflowId };
  const updated: ReliefOrder = {
    ...order, status, vehicleId: status === "Cancelled" ? undefined : vehicleId, stockIssued: order.stockIssued || status === "Dispatched",
    routeId: route?.id ?? order.routeId, etaMinutes: route?.minutes ?? order.etaMinutes,
    updated: time, progress, history: [...order.history, event],
    trackingSince: status === "Dispatched" || (status === "In transit" && order.status === "Delayed") ? elapsedTime(scenario, Date.parse(time)) : order.trackingSince,
  };
  const orders = scenario.orders.map(entry => entry.id === id ? updated : entry);
  const routes = route && !scenario.routes.some(entry => entry.id === route?.id) ? [...scenario.routes, route] : scenario.routes;
  const state: VehicleStatus | undefined = status === "Assigned" ? "Assigned" : status === "Dispatched" ? "In transit" : status === "Delivered" ? "Delivered"
    : status === "Cancelled" && vehicle?.status === "Assigned" ? "Available" : undefined;
  const vehicles = state && vehicle ? scenario.vehicles.map(entry => entry.id !== vehicle.id ? entry : {
    ...entry, status: state, updated: time,
    ...(status === "Delivered" ? { location: camp.location, area: camp.name }
      : status === "Dispatched" ? { location: route?.path[0] ?? supplier.location, area: supplier.area } : {}),
  }) : scenario.vehicles;
  const suppliers = status === "Dispatched" ? scenario.suppliers.map(entry => entry.id !== supplier.id ? entry : {
    ...entry, updated: time,
    inventory: entry.inventory.map(row => ({ ...row, total: row.total - (order.items.find(item => item.resource === row.resource)?.quantity ?? 0) })),
  }) : scenario.suppliers;
  let next: Scenario = { ...scenario, orders, routes, vehicles, suppliers, events: [{ ...event, title: `${id} · ${status}` }, ...scenario.events] };
  if (status !== "Pending approval") next.alerts = next.alerts.map(alert =>
    alert.entityId === id && alert.category === "Approval required" ? { ...alert, read: true } : alert);
  if (status === "Pending approval") next = addAlert(next, newAlert("Approval required", `${id} is awaiting human approval`, "Review stock and delivery details before reserving supplies.", order.priority, id));
  if (status === "Delayed") next = addAlert(next, newAlert("Delivery delay", `${id} delayed`, "Operator recorded a delay for a dispatched shipment.", "High", id));
  if (status === "Delivered") next = addAlert(next, newAlert("Delivery completed", `${id} delivered`, `Confirmed receipt at ${camp.name}.`, "Low", id));
  if (status === "Dispatched") for (const item of order.items) {
    const stock = stockLevels(next, supplier.id, item.resource);
    const threshold = supplier.inventory.find(row => row.resource === item.resource)?.lowStock ?? 50;
    if (stock.total < threshold) next = addAlert(next, newAlert("Low inventory", `Low ${item.resource} stock at ${supplier.name}`, `${stock.unreserved} unreserved units after dispatch.`, "High", supplier.id));
  }
  if (order.workflowId) {
    const linked = next.orders.filter(entry => entry.workflowId === order.workflowId);
    const state = linked.some(entry => entry.status === "Pending approval") ? "Awaiting approval" :
      linked.some(entry => ["Blocked", "Replanning required"].includes(entry.status)) ? "Replanning required" :
      linked.every(entry => ["Delivered", "Cancelled"].includes(entry.status)) ?
        linked.every(entry => entry.status === "Delivered") ? "Completed" : "Partially completed" : "Running";
    next = { ...next, workflows: next.workflows?.map(entry => entry.id === order.workflowId ? { ...entry, status: state } : entry) };
  }
  return { scenario: next, result: { ok: true, message: `${id} · ${status}`, id } };
}

export function assignedWeight(scenario: Scenario, vehicleId: string) {
  return scenario.orders.filter(order => order.vehicleId === vehicleId && reserveStatuses.includes(order.status)).reduce((sum, order) => sum + orderWeight(order), 0);
}
