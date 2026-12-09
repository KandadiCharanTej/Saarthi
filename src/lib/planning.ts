import { distanceKm, formatNumber, getResource, orderWeight, requestLevels, reserveStatuses, stockLevels } from "@/lib/operations";
import { bestRoute, routeFeasible } from "@/lib/routing";
import type { DeliveryRoute, ItemQuantity, Priority, ReliefRequest, ResourceId, Scenario, Vehicle } from "@/types/operations";

export const planningAssumptions: Record<ResourceId, number> = {
  water: 3, food: 2, medicine: .06, "first-aid": .035, blankets: .25, shelter: .04, hygiene: .2,
};
export const priorityWeights = { severity: 25, urgency: 15, shortage: 20, population: 10, waiting: 10, deadline: 15, stock: 5 };
const severity: Record<Priority, number> = { Critical: 1, High: .75, Medium: .45, Low: .2 };
const urgency: Record<ResourceId, number> = { water: 1, food: .9, medicine: 1, "first-aid": .9, blankets: .5, shelter: .7, hygiene: .5 };

export function assessDemand(scenario: Scenario, request: ReliefRequest, now = Date.now(), weights = scenario.planning?.weights ?? priorityWeights) {
  const incident = scenario.incidents.find(entry => entry.id === request.incidentId);
  const camp = scenario.camps.find(entry => entry.id === request.campId);
  const region = scenario.regions.find(entry => entry.id === camp?.regionId);
  const population = camp?.occupancy ?? region?.population ?? incident?.population ?? 0;
  const rows = request.items.map(item => ({
    resource: item.resource, ...requestLevels(scenario, request.id, item.resource),
    planningEstimate: Math.ceil(population * (scenario.planning?.rates ?? planningAssumptions)[item.resource]),
  }));
  const total = rows.reduce((sum, row) => sum + row.required, 0);
  const unallocated = rows.reduce((sum, row) => sum + Math.max(0, row.remaining - row.reserved), 0);
  const shortage = rows.reduce((sum, row) => sum + row.shortage, 0);
  const waitingHours = Math.max(0, (now - Date.parse(request.created)) / 3_600_000);
  const deadlineHours = request.deadline ? (Date.parse(request.deadline) - now) / 3_600_000 : 24;
  const factors = {
    severity: Math.max(severity[incident?.severity ?? "Low"], severity[request.priority]),
    urgency: Math.max(0, ...request.items.map(item => urgency[item.resource])),
    shortage: Math.min(1, unallocated / Math.max(1, total)),
    population: Math.min(1, population / 5000),
    waiting: Math.min(1, waitingHours / 48),
    deadline: Math.min(1, Math.max(0, 1 - deadlineHours / 48)),
    stock: Math.min(1, shortage / Math.max(1, unallocated)),
  };
  const contributions = Object.entries(factors).map(([name, value]) => ({ name, points: Math.round(value * weights[name as keyof typeof weights] * 10) / 10 }));
  const totalWeight = Object.values(weights).reduce((sum, value) => sum + value, 0);
  const score = Math.round(contributions.reduce((sum, entry) => sum + entry.points, 0) * 100 / Math.max(totalWeight, 1));
  const priority: Priority = score >= 75 ? "Critical" : score >= 57 ? "High" : score >= 36 ? "Medium" : "Low";
  const explanation = `${priority} · ${score}/100. ${formatNumber(unallocated)} units unallocated, ${formatNumber(shortage)} without eligible stock. ${contributions.sort((a, b) => b.points - a.points).slice(0, 3).map(entry => `${entry.name} +${entry.points}`).join(", ")}.`;
  return { requestId: request.id, score, priority, explanation, contributions, rows, population, unallocated, shortage };
}

export function rankSuppliers(scenario: Scenario, request: ReliefRequest, resource: ResourceId, units: number, stock?: Map<string, number>) {
  const camp = scenario.camps.find(entry => entry.id === request.campId);
  if (!camp || camp.access === "Closed" || units <= 0) return [];
  return scenario.suppliers.flatMap(supplier => {
    if (!supplier.available || supplier.access === "Closed") return [];
    const levels = stockLevels(scenario, supplier.id, resource);
    const available = stock?.get(`${supplier.id}/${resource}`) ?? levels.available;
    if (available <= 0) return [];
    const km = distanceKm(supplier.location, camp.location);
    const score = 45 * Math.min(1, available / units) + 25 * supplier.reliability / 100 +
      20 / (1 + km / 8) + 10 * (1 - levels.reserved / Math.max(1, levels.total)) - (supplier.access === "Restricted" ? 9 : 0);
    return [{ supplierId: supplier.id, name: supplier.name, available, quantity: Math.min(available, units), kilometers: km,
      score: Math.round(score * 10) / 10, reason: `${formatNumber(available)} available, ${km.toFixed(1)} km straight-line to camp, ${supplier.reliability}% reliability, ${levels.reserved} reserved.` }];
  }).sort((a, b) => b.score - a.score || a.supplierId.localeCompare(b.supplierId));
}

export function rankVehicles(scenario: Scenario, supplierId: string, items: ItemQuantity[], route: DeliveryRoute, excluded = new Set<string>()) {
  const supplier = scenario.suppliers.find(entry => entry.id === supplierId);
  const weight = orderWeight({ items });
  if (!supplier || !routeFeasible(route, scenario.restrictions)) return [];
  return scenario.vehicles.flatMap(vehicle => {
    const committed = scenario.orders.some(order => order.vehicleId === vehicle.id && reserveStatuses.includes(order.status));
    if (committed || excluded.has(vehicle.id) || !["Available", "Delivered"].includes(vehicle.status) || vehicle.capacity < weight ||
      (vehicle.type === "Ambulance" && items.some(item => !["medicine", "first-aid"].includes(item.resource)))) return [];
    const kilometers = distanceKm(vehicle.location, supplier.location);
    const score = 65 / (1 + kilometers / 7) + 35 * weight / vehicle.capacity;
    return [{ vehicle, kilometers, score, reason: `${weight.toFixed(1)} kg within ${vehicle.capacity} kg payload, ${kilometers.toFixed(1)} km straight-line to warehouse.` }];
  }).sort((a, b) => b.score - a.score || a.vehicle.id.localeCompare(b.vehicle.id));
}

export interface DeliveryProposal {
  requestId: string; supplierId: string; vehicle: Vehicle; route: DeliveryRoute; items: ItemQuantity[];
  priority: Priority; reasons: string[];
}

export function optimise(scenario: Scenario, incidentId: string, onlyRequestId?: string, now = Date.now()) {
  const requests = scenario.requests.filter(request => request.incidentId === incidentId && (!onlyRequestId || request.id === onlyRequestId));
  const demands = requests.map(request => ({ request, assessment: assessDemand(scenario, request, now) }))
    .sort((a, b) => b.assessment.score - a.assessment.score || a.request.created.localeCompare(b.request.created) || a.request.id.localeCompare(b.request.id));
  const stock = new Map<string, number>();
  const usedVehicles = new Set<string>();
  const deliveries: DeliveryProposal[] = [];
  const routes = new Map<string, DeliveryRoute | undefined>();
  const unmet: { requestId: string; resource: ResourceId; quantity: number; reason: string }[] = [];
  let totalDemand = 0;
  let criticalAllocated = 0;
  for (const { request, assessment } of demands) {
    const incident = scenario.incidents.find(entry => entry.id === request.incidentId);
    if (!incident || ["Closed", "Contained"].includes(incident.status)) continue;
    for (const row of assessment.rows) {
      let remaining = Math.max(0, row.remaining - row.reserved);
      totalDemand += remaining;
      const unitWeight = getResource(row.resource).weightKg;
      for (const delivery of deliveries.filter(entry => entry.requestId === request.id)) {
        if (delivery.vehicle.type === "Ambulance" && !["medicine", "first-aid"].includes(row.resource)) continue;
        const key = `${delivery.supplierId}/${row.resource}`;
        const available = stock.get(key) ?? stockLevels(scenario, delivery.supplierId, row.resource).available;
        const quantity = Math.min(remaining, available, Math.floor((delivery.vehicle.capacity - orderWeight(delivery)) / unitWeight));
        if (quantity <= 0) continue;
        delivery.items.push({ resource: row.resource, quantity });
        delivery.reasons.push(`Consolidated ${quantity} ${getResource(row.resource).unit} of ${getResource(row.resource).name.toLowerCase()} within the remaining payload.`);
        stock.set(key, available - quantity);
        remaining -= quantity;
        if (request.priority === "Critical" || assessment.priority === "Critical") criticalAllocated += quantity;
      }
      while (remaining > 0) {
        const ranked = rankSuppliers(scenario, request, row.resource, remaining, stock);
        let candidate: DeliveryProposal | undefined;
        for (const supplier of ranked) {
          const routeKey = `${supplier.supplierId}/${request.campId}`;
          if (!routes.has(routeKey)) routes.set(routeKey, bestRoute(scenario, supplier.supplierId, request.campId));
          const route = routes.get(routeKey);
          if (!route) continue;
          if (request.deadline && Date.parse(request.deadline) > now && now + route.minutes * 60_000 > Date.parse(request.deadline)) continue;
          const compatible = rankVehicles(scenario, supplier.supplierId, [{ resource: row.resource, quantity: 1 }], route, usedVehicles);
          const fitting = compatible.map(entry => ({ ...entry, quantity: Math.min(remaining, supplier.available, Math.floor(entry.vehicle.capacity / unitWeight)) }))
            .filter(entry => entry.quantity > 0)
            .sort((a, b) => b.quantity - a.quantity || b.score - a.score || a.vehicle.id.localeCompare(b.vehicle.id))[0];
          if (!fitting) continue;
          candidate = { requestId: request.id, supplierId: supplier.supplierId, vehicle: fitting.vehicle, route,
            items: [{ resource: row.resource, quantity: fitting.quantity }], priority: assessment.priority,
            reasons: [assessment.explanation, supplier.reason, `${fitting.quantity} units fit the ${fitting.vehicle.capacity} kg vehicle payload.`, `Simulated route: ${route.minutes} minutes.`] };
          stock.set(`${supplier.supplierId}/${row.resource}`, supplier.available - fitting.quantity);
          usedVehicles.add(fitting.vehicle.id);
          deliveries.push(candidate);
          remaining -= fitting.quantity;
          if (request.priority === "Critical" || assessment.priority === "Critical") criticalAllocated += fitting.quantity;
          break;
        }
        if (!candidate) break;
      }
      if (remaining) unmet.push({ requestId: request.id, resource: row.resource, quantity: remaining, reason: "Insufficient eligible stock, compatible fleet capacity, or feasible routes within the deadline." });
    }
  }
  const unfulfilled = unmet.reduce((sum, entry) => sum + entry.quantity, 0);
  return { assessments: demands.map(entry => entry.assessment), deliveries, unmet, totalDemand,
    allocated: totalDemand - unfulfilled, unfulfilled, criticalAllocated, inventoryReserved: 0,
    vehicles: usedVehicles.size, kilometers: deliveries.reduce((sum, entry) => sum + (entry.route.kilometers ?? 0), 0) };
}
