import { resources } from "@/data/scenario";
import type { Coordinates, OrderStatus, ReliefOrder, ResourceId, Scenario, VehicleStatus } from "@/types/operations";

export const quantity = new Intl.NumberFormat("en-IN");
export const formatNumber = (value: number) => quantity.format(value);
export const formatTime = (time: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(time));
export const formatDate = (time: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(time));
export const getResource = (id: ResourceId) => resources.find(resource => resource.id === id)!;
export const percent = (part: number, total: number) => total ? Math.round((part / total) * 100) : 0;
export const reserveStatuses: OrderStatus[] = ["Approved", "Assigned", "Dispatched", "In transit", "Delayed", "Replanning required", "Blocked"];
export const dispatchStatuses: OrderStatus[] = ["Dispatched", "In transit", "Delayed", "Replanning required", "Blocked"];
export const activeVehicleStatuses: VehicleStatus[] = ["Available", "Assigned", "In transit"];
export const transitions: Record<OrderStatus, OrderStatus[]> = {
  Draft: ["Pending approval", "Cancelled"],
  "Pending approval": ["Approved", "Cancelled"],
  Approved: ["Assigned", "Cancelled"],
  Assigned: ["Dispatched", "Cancelled"],
  Dispatched: ["In transit", "Delayed"],
  "In transit": ["Delivered", "Delayed"],
  Delayed: ["In transit"],
  "Replanning required": ["Cancelled"],
  Blocked: ["Cancelled"],
  Delivered: [],
  Cancelled: [],
};
export const transitionLabels: Partial<Record<OrderStatus, string>> = {
  "Pending approval": "Request approval", Approved: "Approve order", Assigned: "Assign vehicle",
  Dispatched: "Dispatch order", "In transit": "Start transit", Delivered: "Confirm delivery", Cancelled: "Cancel order",
  Delayed: "Report delay",
};

export function distanceKm(a: Coordinates, b: Coordinates) {
  const radians = (value: number) => value * Math.PI / 180;
  const h = Math.sin(radians(b[0] - a[0]) / 2) ** 2 +
    Math.cos(radians(a[0])) * Math.cos(radians(b[0])) * Math.sin(radians(b[1] - a[1]) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function routeDistance(path: Coordinates[]) {
  return path.slice(1).reduce((total, point, index) => total + distanceKm(path[index], point), 0);
}

export function stockLevels(scenario: Scenario, supplierId: string, resource: ResourceId) {
  const supplier = scenario.suppliers.find(entry => entry.id === supplierId);
  const total = supplier?.inventory.find(row => row.resource === resource)?.total ?? 0;
  const reserved = scenario.orders
    .filter(order => order.supplierId === supplierId && !order.stockIssued && reserveStatuses.includes(order.status))
    .flatMap(order => order.items)
    .reduce((sum, item) => item.resource === resource ? sum + item.quantity : sum, 0);
  const unreserved = Math.max(0, total - reserved);
  return { total, reserved, unreserved, available: supplier?.available && supplier.access !== "Closed" ? unreserved : 0 };
}

export function requestLevels(scenario: Scenario, requestId: string, resource: ResourceId, excludeId?: string) {
  const required = scenario.requests.find(request => request.id === requestId)?.items.find(item => item.resource === resource)?.quantity ?? 0;
  let delivered = 0;
  let reserved = 0;
  for (const order of scenario.orders) {
    if (order.requestId !== requestId || order.id === excludeId) continue;
    const units = order.items.find(item => item.resource === resource)?.quantity ?? 0;
    if (order.status === "Delivered") delivered += units;
    if (reserveStatuses.includes(order.status)) reserved += units;
  }
  const available = scenario.suppliers.reduce((sum, supplier) => sum + stockLevels(scenario, supplier.id, resource).available, 0);
  return { required, delivered, reserved, available, remaining: Math.max(0, required - delivered), shortage: Math.max(0, required - delivered - reserved - available) };
}

export function requestProgress(scenario: Scenario, id: string) {
  const rows = scenario.requests.find(request => request.id === id)?.items.map(item => requestLevels(scenario, id, item.resource)) ?? [];
  const required = rows.reduce((sum, row) => sum + row.required, 0);
  const delivered = rows.reduce((sum, row) => sum + row.delivered, 0);
  const reserved = rows.reduce((sum, row) => sum + row.reserved, 0);
  const shortage = rows.reduce((sum, row) => sum + row.shortage, 0);
  const status = delivered >= required ? "Fulfilled" : delivered + reserved > 0 ? "In progress" : "Open";
  return { required, delivered, reserved, shortage, progress: percent(delivered, required), status };
}

export function resourceTotals(scenario: Scenario) {
  return resources.map(resource => {
    const stock = scenario.suppliers.map(supplier => stockLevels(scenario, supplier.id, resource.id));
    const required = scenario.requests.flatMap(request => request.items).filter(item => item.resource === resource.id).reduce((sum, item) => sum + item.quantity, 0);
    const delivered = scenario.orders.filter(order => order.status === "Delivered").flatMap(order => order.items)
      .filter(item => item.resource === resource.id).reduce((sum, item) => sum + item.quantity, 0);
    const total = stock.reduce((sum, row) => sum + row.total, 0);
    const reserved = stock.reduce((sum, row) => sum + row.reserved, 0);
    const available = stock.reduce((sum, row) => sum + row.available, 0);
    return { ...resource, total, reserved, available, required, delivered, unmet: Math.max(0, required - delivered), shortage: Math.max(0, required - delivered - reserved - available) };
  });
}

export function metrics(scenario: Scenario, operationId: string) {
  const active = scenario.incidents.filter(incident => !["Closed", "Contained"].includes(incident.status));
  const operation = scenario.incidents.find(incident => incident.id === operationId);
  const supply = resourceTotals(scenario);
  const critical = scenario.requests.filter(request => request.priority === "Critical" && requestProgress(scenario, request.id).status !== "Fulfilled");
  return {
    active, population: operation?.population ?? 0, critical,
    inventory: supply.reduce((sum, row) => sum + row.available, 0),
    vehicles: scenario.vehicles.filter(vehicle => activeVehicleStatuses.includes(vehicle.status)),
    engaged: scenario.vehicles.filter(vehicle => ["Assigned", "In transit"].includes(vehicle.status)),
    transit: scenario.orders.filter(order => dispatchStatuses.includes(order.status) && (order.stockIssued || ["Dispatched", "In transit", "Delayed"].includes(order.status))),
    delivered: scenario.orders.filter(order => order.status === "Delivered"),
    pending: scenario.orders.filter(order => order.status === "Pending approval"),
    fulfilment: percent(supply.reduce((sum, row) => sum + row.delivered, 0), supply.reduce((sum, row) => sum + row.required, 0)),
  };
}

export function assignedOrder(scenario: Scenario, id: string) {
  const orders = scenario.orders.filter(order => order.vehicleId === id && order.status !== "Cancelled");
  return orders.find(order => order.status !== "Delivered") ?? orders.at(-1);
}

export function orderWeight(order: Pick<ReliefOrder, "items">) {
  return order.items.reduce((weight, item) => weight + item.quantity * getResource(item.resource).weightKg, 0);
}

export function orderContext(scenario: Scenario, order: ReliefOrder) {
  const request = scenario.requests.find(entry => entry.id === order.requestId);
  return {
    request, incident: scenario.incidents.find(entry => entry.id === request?.incidentId),
    camp: scenario.camps.find(entry => entry.id === request?.campId),
    supplier: scenario.suppliers.find(entry => entry.id === order.supplierId),
    vehicle: scenario.vehicles.find(entry => entry.id === order.vehicleId),
  };
}
