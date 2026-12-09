import { createScenario, seedTime } from "@/data/scenario";
import { distanceKm, routeDistance } from "@/lib/operations";
import { bestRoute, routeSegments } from "@/lib/routing";
import type { Scenario } from "@/types/operations";

export function seedScenario(): Scenario {
  const scenario = createScenario();
  scenario.incidents = scenario.incidents.map(incident => ({ ...incident, created: seedTime, description: incident.risk }));
  scenario.camps = scenario.camps.map(camp => ({ ...camp, occupancy: Math.floor(camp.capacity * .72), access: "Open", incidentId: scenario.incidents[0].id, priority: "High" }));
  scenario.regions = scenario.regions.map(region => ({ ...region, access: region.severity === "Critical" ? "Restricted" : "Open", infrastructure: "Scenario infrastructure assessment" }));
  scenario.requests = scenario.requests.map(request => ({ ...request, deadline: "2026-07-14T20:00:00.000Z" }));
  scenario.suppliers = scenario.suppliers.map(supplier => ({ ...supplier, access: "Open", updated: seedTime, inventory: supplier.inventory.map(item => ({ ...item, lowStock: 50 })) }));
  scenario.restrictions = scenario.restrictions.map(restriction => ({ ...restriction, severity: "Critical", created: seedTime, source: "seed" }));
  scenario.routes = scenario.routes.map(route => ({ ...route, source: "seeded", updated: seedTime, kilometers: routeDistance(route.path), segments: routeSegments(route.path) }));
  for (const order of scenario.orders) {
    order.created = order.history[0].time;
    order.updated = order.history.at(-1)?.time;
    const request = scenario.requests.find(entry => entry.id === order.requestId)!;
    const route = ["Assigned", "Dispatched", "In transit", "Delivered"].includes(order.status) ? bestRoute(scenario, order.supplierId, request.campId) : undefined;
    if (route) {
      order.routeId = route.id;
      if (!scenario.routes.some(entry => entry.id === route.id)) scenario.routes.push(route);
    }
    if (["Dispatched", "In transit", "Delivered"].includes(order.status)) {
      order.stockIssued = true;
      if (order.status !== "Delivered") {
        const supplier = scenario.suppliers.find(entry => entry.id === order.supplierId)!;
        supplier.inventory = supplier.inventory.map(row => ({ ...row, total: row.total - (order.items.find(item => item.resource === row.resource)?.quantity ?? 0) }));
      }
      if (route && order.status !== "Delivered") {
        const vehicle = scenario.vehicles.find(entry => entry.id === order.vehicleId);
        const point = route.path[Math.floor(route.path.length / 2)];
        if (vehicle && distanceKm(vehicle.location, point) > 2) vehicle.location = point;
      }
    }
  }
  scenario.events = scenario.events.map(event => ({ ...event, source: "seed" }));
  return scenario;
}
