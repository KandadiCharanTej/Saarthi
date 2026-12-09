import { center } from "@/data/scenario";
import { distanceKm, metrics, percent, requestProgress, stockLevels } from "@/lib/operations";
import type { Alert, DeliveryRoute, ReliefRequest, Scenario, SimulationEvent } from "@/types/operations";

export function newAlert(category: Alert["category"], title: string, detail: string, severity: Alert["severity"], entityId?: string): Alert {
  return { id: crypto.randomUUID(), time: new Date().toISOString(), category, title, detail, severity, entityId, read: false };
}

export function addAlert(scenario: Scenario, alert: Alert): Scenario {
  return { ...scenario, alerts: [alert, ...scenario.alerts], events: [alert, ...scenario.events] };
}

export function changeVehicleStatus(scenario: Scenario, id: string, status: Scenario["vehicles"][number]["status"]): Scenario {
  const vehicles = scenario.vehicles.map(vehicle => vehicle.id === id ? { ...vehicle, status, updated: new Date().toISOString() } : vehicle);
  if (!["Breakdown", "Unavailable"].includes(status)) return { ...scenario, vehicles };
  const orders = scenario.orders.map(order => {
    if (order.vehicleId !== id || !["Assigned", "Dispatched", "In transit"].includes(order.status)) return order;
    return {
      ...order, vehicleId: undefined, status: "Approved" as const,
      history: [...order.history, { id: crypto.randomUUID(), title: "Vehicle reassignment required", detail: `${id} · ${status}`, time: new Date().toISOString(), severity: "High" as const }],
    };
  });
  return { ...scenario, vehicles, orders };
}

export function simulate(scenario: Scenario, event: SimulationEvent, operationId: string): { scenario: Scenario; message: string } {
  const finish = (next: Scenario, alert: Alert) => ({ scenario: addAlert(next, alert), message: alert.title });
  const unchanged = (message: string) => ({ scenario, message });
  switch (event.type) {
    case "start-flood": {
      const current = scenario.incidents.find(incident => incident.id === operationId);
      if (!current) return unchanged("Choose an operation in settings.");
      const incidents = scenario.incidents.map(incident => incident.id === current.id
        ? { ...incident, type: "Flood" as const, severity: "Critical" as const, status: "Responding" as const, updated: new Date().toISOString(), weather: "29°C · Heavy rain · Amber outlook" }
        : incident);
      return finish({ ...scenario, incidents }, newAlert("Weather warning", "Flood exercise started", `Response posture activated for ${current.name}.`, "High", current.id));
    }
    case "demand-surge": {
      const request = scenario.requests.find(entry => entry.id === event.requestId);
      if (!request) return unchanged("Choose a relief request.");
      const requests = scenario.requests.map(entry => entry.id === request.id
        ? { ...entry, items: entry.items.map(item => ({ ...item, quantity: Math.min(1_000_000, Math.ceil(item.quantity * 1.25)) })), priority: "Critical" as const }
        : entry);
      return finish({ ...scenario, requests }, newAlert("High-priority request", `${request.id} escalated after demand surge`, "Scenario quantities increased by up to 25% and the request is now critical.", "Critical", request.id));
    }
    case "road-block": {
      const route = scenario.routes.find(entry => entry.id === event.restrictionId);
      if (!route || route.status === "Blocked") return unchanged("Choose an open route to simulate a closure.");
      const location = route.path[Math.floor(route.path.length / 2)] ?? center;
      const restriction = { id: crypto.randomUUID(), name: route.name, location, reason: "Exercise road closure", active: true };
      const routes = scenario.routes.map(entry => entry.id === route.id
        ? { ...entry, status: "Blocked" as const, risk: "Critical" as const, restriction: restriction.reason, avoids: location }
        : entry);
      return finish({ ...scenario, routes, restrictions: [...scenario.restrictions, restriction], comparison: undefined },
        newAlert("Road blockage", `${route.name} blocked`, "A new simulated closure is visible on the operations map.", "Critical", route.id));
    }
    case "vehicle-breakdown": {
      const vehicle = scenario.vehicles.find(entry => entry.id === event.vehicleId);
      if (!vehicle || vehicle.status === "Breakdown") return unchanged("Choose an operational vehicle.");
      return finish(changeVehicleStatus(scenario, vehicle.id, "Breakdown"),
        newAlert("Vehicle breakdown", `${vehicle.id} reported a breakdown`, "The vehicle is unavailable. Any active order returns to the approved queue for manual reassignment.", "High", vehicle.id));
    }
    case "supplier-shortage": {
      const supplier = scenario.suppliers.find(entry => entry.id === event.supplierId);
      if (!supplier?.available) return unchanged("Choose an available supplier.");
      const suppliers = scenario.suppliers.map(entry => entry.id === supplier.id ? {
        ...entry,
        inventory: entry.inventory.map(item => {
          const stock = stockLevels(scenario, entry.id, item.resource);
          return { ...item, total: stock.reserved + Math.floor(stock.unreserved / 2) };
        }),
      } : entry);
      return finish({ ...scenario, suppliers }, newAlert("Critical supply shortage", `${supplier.name} lost half its unreserved stock`, "Existing order reservations were preserved.", "Critical", supplier.id));
    }
    case "critical-request": {
      const camp = scenario.camps.find(entry => entry.id === event.campId);
      if (!camp || !scenario.incidents.some(incident => incident.id === event.incidentId)) return unchanged("Choose a camp and an operation.");
      const request: ReliefRequest = {
        id: `REQ-${String(scenario.requests.length + 1).padStart(3, "0")}`, campId: camp.id, incidentId: event.incidentId,
        created: new Date().toISOString(), priority: "Critical", items: [{ resource: "water", quantity: 2400 }, { resource: "shelter", quantity: 120 }],
      };
      return finish({ ...scenario, requests: [...scenario.requests, request] },
        newAlert("High-priority request", `Critical request added at ${camp.name}`, "The camp requested 2,400 L of water and 120 shelter kits.", "Critical", request.id));
    }
    case "replan": {
      const original = [...scenario.routes].reverse().find(route => route.status === "Blocked" && route.avoids) ?? scenario.routes.find(route => route.status === "Blocked");
      if (!original) return unchanged("Block a corridor before generating an exercise diversion.");
      const existing = scenario.routes.find(route => route.status !== "Blocked" && route.supplierId === original.supplierId && route.campId === original.campId);
      const start = original.path[0];
      const end = original.path[original.path.length - 1];
      const corridor = original.avoids ?? original.path[Math.floor(original.path.length / 2)];
      const offset = corridor[0] + (distanceKm(start, end) > 4 ? 0.023 : -0.02);
      const revised: DeliveryRoute = existing ?? {
        ...original, id: `RTE-${crypto.randomUUID().slice(0, 6).toUpperCase()}`, name: `${original.name} diversion`,
        path: [start, [offset, start[1]], [offset, end[1]], end], minutes: original.minutes + 12,
        risk: "Medium", status: "Proposed", restriction: "Exercise waypoint diversion · operator review required", vehicleId: undefined,
      };
      const counts = metrics(scenario, operationId);
      const scoped = scenario.requests.filter(request => request.campId === original.campId)
        .map(request => requestProgress(scenario, request.id));
      const fulfilment = percent(scoped.reduce((total, request) => total + request.delivered, 0), scoped.reduce((total, request) => total + request.required, 0));
      const utilisation = percent(counts.engaged.length, scenario.vehicles.length);
      const comparison = {
        original: { name: original.name, routeId: original.id, minutes: original.minutes, fulfilment, utilisation },
        revised: { name: revised.name, routeId: revised.id, minutes: revised.minutes, fulfilment, utilisation }, approved: false,
      };
      return finish({ ...scenario, comparison, routes: existing ? scenario.routes : [...scenario.routes, revised], conflictResolved: false },
        newAlert("Approval required", "Exercise diversion ready for review", "Compare the previous corridor and the proposed diversion. Dispatch remains a separate operator action.", "High", revised.id));
    }
    case "approve-plan": {
      const comparison = scenario.comparison;
      if (!comparison || comparison.approved) return unchanged("There is no revised plan awaiting approval.");
      return finish({ ...scenario, comparison: { ...comparison, approved: true }, conflictResolved: true },
        newAlert("Approval required", "Exercise diversion approved", "Human operator approved the demonstration plan. No order was dispatched.", "Low", comparison.revised.routeId));
    }
  }
}
