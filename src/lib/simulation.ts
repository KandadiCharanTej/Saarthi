import { approveRevisedPlan, rejectRevisedPlan, replan } from "@/lib/replanning";
import { routeFeasible, segmentId } from "@/lib/routing";
import { reserveStatuses, stockLevels } from "@/lib/operations";
import { elapsedTime, freezePositions, interpolate, track } from "@/lib/tracking";
import type { Alert, DeliveryRoute, ReliefRequest, Scenario, SimulationEvent } from "@/types/operations";

export function newAlert(category: Alert["category"], title: string, detail: string, severity: Alert["severity"], entityId?: string): Alert {
  return { id: crypto.randomUUID(), time: new Date().toISOString(), category, title, detail, severity, entityId, read: false };
}

export function addAlert(scenario: Scenario, alert: Alert): Scenario {
  if (scenario.alerts.some(previous => !previous.read && previous.category === alert.category &&
    previous.entityId === alert.entityId && previous.title === alert.title)) return scenario;
  return { ...scenario, alerts: [alert, ...scenario.alerts], events: [alert, ...scenario.events] };
}

export function changeVehicleStatus(scenario: Scenario, id: string, status: Scenario["vehicles"][number]["status"]): Scenario {
  const vehicles = scenario.vehicles.map(vehicle => vehicle.id === id ? { ...vehicle, status, updated: new Date().toISOString() } : vehicle);
  if (!["Breakdown", "Unavailable"].includes(status)) return { ...scenario, vehicles };
  const orders = scenario.orders.map(order => {
    if (order.vehicleId !== id || !reserveStatuses.includes(order.status)) return order;
    const resumeStatus = order.stockIssued ? "In transit" as const : "Assigned" as const;
    return {
      ...order,
      vehicleId: undefined,
      status: "Replanning required" as const,
      resumeStatus,
      history: [...order.history, { id: crypto.randomUUID(), title: "Vehicle reassignment required", detail: `${id} · ${status}`, time: new Date().toISOString(), severity: "High" as const }],
    };
  });
  const routes = scenario.routes.map(route => route.vehicleId === id ? { ...route, vehicleId: undefined } : route);
  return { ...scenario, vehicles, orders, routes };
}

export function applyRoadRestriction(scenario: Scenario, restriction: Scenario["restrictions"][number]) {
  const restrictions = [...scenario.restrictions.filter(entry => entry.id !== restriction.id), restriction];
  const time = new Date().toISOString();
  const updatedRoutes = scenario.routes.map(route => {
    const wasAccessible = route.status !== "Blocked";
    if (wasAccessible && !routeFeasible(route, restrictions)) {
      return { ...route, status: "Blocked" as const, risk: "Critical" as const, restriction: restriction.reason, avoids: restriction.location, updated: time };
    }
    if (!restriction.active && !wasAccessible && routeFeasible({ ...route, status: "Proposed" }, restrictions)) {
      return { ...route, status: "Proposed" as const, risk: "Medium" as const, restriction: "Restriction lifted in the exercise", avoids: undefined, updated: time };
    }
    return route;
  });
  const blocked = new Set(updatedRoutes.filter(route => route.status === "Blocked").map(route => route.id));
  const impacted = scenario.orders.filter(order => order.routeId && blocked.has(order.routeId) && ["Assigned", "Dispatched", "In transit", "Delayed"].includes(order.status));
  const orders = scenario.orders.map(order => !impacted.includes(order) ? order : {
    ...order,
    status: "Replanning required" as const,
    resumeStatus: order.stockIssued ? "In transit" as const : "Assigned" as const,
    updated: time,
    history: [...order.history, { id: crypto.randomUUID(), title: "Replanning required", detail: restriction.reason, time, severity: "High" as const }],
  });
  let next: Scenario = { ...scenario, routes: updatedRoutes, restrictions, orders, comparison: undefined };
  if (restriction.active) next = addAlert(next, newAlert("Road blockage", `${restriction.name} blocked`, `${impacted.length} active orders require replanning.`, "Critical", restriction.id));
  for (const order of impacted) next = addAlert(next, newAlert("Replanning required", `${order.id} requires a diversion`, restriction.reason, "High", order.id));
  return { scenario: next, message: restriction.active ? `${restriction.name} blocked` : `${restriction.name} restriction lifted` };
}

export function simulate(scenario: Scenario, event: SimulationEvent, operationId: string, alternatives: DeliveryRoute[] = []): { scenario: Scenario; message: string } {
  const finish = (next: Scenario, alert: Alert) => ({ scenario: addAlert(next, alert), message: alert.title });
  const unchanged = (message: string) => ({ scenario, message });

  switch (event.type) {
    case "start-flood": {
      const current = scenario.incidents.find(incident => incident.id === operationId);
      if (!current) return unchanged("Choose an operation in settings.");
      const incidents = scenario.incidents.map(incident => incident.id === current.id
        ? { ...incident, type: "Flood" as const, severity: "Critical" as const, status: "Responding" as const, updated: new Date().toISOString(), weather: "29°C · Heavy rain · Amber outlook", population: Math.min(100_000_000, Math.ceil(incident.population * 1.15)) }
        : incident);
      const requests = scenario.requests.map(request => request.incidentId === current.id
        ? { ...request, items: request.items.map(item => ({ ...item, quantity: Math.min(1_000_000, Math.ceil(item.quantity * 1.15)) })) } : request);
      return finish({ ...scenario, incidents, requests }, newAlert("Weather warning", "Flood exercise escalated", `Response activated for ${current.name}. Population estimate and requested quantities increased by up to 15%.`, "High", current.id));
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
      const index = Math.floor((route.path.length - 1) / 2);
      const a = route.path[index];
      const b = route.path[index + 1];
      if (!a || !b) return unchanged("Choose a corridor with at least one road segment.");
      const location: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      return applyRoadRestriction(scenario, {
        id: crypto.randomUUID(), name: route.name, location, reason: "Exercise road closure", active: true,
        segmentId: segmentId(a, b), severity: "Critical", created: new Date().toISOString(), source: "simulation",
      });
    }
    case "vehicle-breakdown": {
      const vehicle = scenario.vehicles.find(entry => entry.id === event.vehicleId);
      if (!vehicle || vehicle.status === "Breakdown") return unchanged("Choose an operational vehicle.");
      return finish(changeVehicleStatus(scenario, vehicle.id, "Breakdown"),
        newAlert("Vehicle breakdown", `${vehicle.id} reported a breakdown`, "The vehicle is unavailable. Affected deliveries require a replacement plan.", "High", vehicle.id));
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
    case "supplier-unavailable": {
      const supplier = scenario.suppliers.find(entry => entry.id === event.supplierId);
      if (!supplier?.available) return unchanged("Choose an available supplier.");
      const time = new Date().toISOString();
      const affected = scenario.orders.filter(order => order.supplierId === supplier.id && !order.stockIssued && ["Approved", "Assigned"].includes(order.status));
      const orders = scenario.orders.map(order => !affected.includes(order) ? order : {
        ...order, status: "Replanning required" as const, resumeStatus: "Assigned" as const, updated: time,
        history: [...order.history, { id: crypto.randomUUID(), time, title: "Warehouse unavailable", detail: "Existing reservation held for review.", severity: "High" as const }],
      });
      return finish(
        { ...scenario, orders, comparison: undefined, suppliers: scenario.suppliers.map(row => row.id === supplier.id ? { ...row, available: false, updated: time } : row) },
        newAlert("Supplier unavailable", `${supplier.name} disabled in the exercise`, `${affected.length} reserved shipments require reassessment.`, "High", supplier.id),
      );
    }
    case "delivery-delay": {
      const order = scenario.orders.find(row => row.id === event.orderId && row.stockIssued && ["Dispatched", "In transit"].includes(row.status));
      if (!order) return unchanged("Choose a dispatched delivery.");
      const time = Date.now();
      const route = scenario.routes.find(row => row.id === order.routeId);
      const progress = route && scenario.tracking ? track(scenario, order, route, time).progress : order.progress;
      const alert = newAlert("Delivery delay", `${order.id} delayed by ${event.minutes} min`, "The exercise ETA increased; assigned cargo remains committed.", "High", order.id);
      return finish({
        ...freezePositions(scenario, time),
        orders: scenario.orders.map(row => row.id === order.id ? {
          ...row, status: "Delayed", etaMinutes: row.etaMinutes + event.minutes, progress, trackingSince: elapsedTime(scenario, time),
          updated: alert.time, history: [...row.history, alert],
        } : row),
      }, alert);
    }
    case "critical-request": {
      const camp = scenario.camps.find(entry => entry.id === event.campId);
      if (!camp || !scenario.incidents.some(incident => incident.id === event.incidentId)) return unchanged("Choose a camp and an operation.");
      const request: ReliefRequest = {
        id: `REQ-${String(scenario.requests.length + 1).padStart(3, "0")}`,
        campId: camp.id, incidentId: event.incidentId, created: new Date().toISOString(), priority: "Critical",
        items: [{ resource: "water", quantity: 2400 }, { resource: "shelter", quantity: 120 }],
      };
      return finish({ ...scenario, requests: [...scenario.requests, request] },
        newAlert("High-priority request", `Critical request added at ${camp.name}`, "The camp requested 2,400 L of water and 120 shelter kits.", "Critical", request.id));
    }
    case "delivery-progress": {
      const order = scenario.orders.find(entry => entry.id === event.orderId);
      if (!order || !order.stockIssued || !["Dispatched", "In transit"].includes(order.status)) return unchanged("Choose an active dispatched order.");
      const route = scenario.routes.find(entry => entry.id === order.routeId);
      if (!route || !routeFeasible(route, scenario.restrictions) || !order.vehicleId) return unchanged("The delivery requires a feasible route and assigned vehicle.");
      const baseline = scenario.tracking ? track(scenario, order, route, Date.now()).progress : order.progress ?? 0;
      if (baseline >= 95) return unchanged("Confirm receipt in Response Plans to complete this delivery.");
      const progress = Math.min(95, baseline + 25);
      const point = interpolate(route.path, progress / 100);
      const time = new Date().toISOString();
      const update = { id: crypto.randomUUID(), time, title: `${order.id} · delivery progress`, detail: `Simulated position advanced to ${progress}% of the route.`, severity: "Low" as const, entityId: order.id };
      return {
        scenario: {
          ...scenario,
          orders: scenario.orders.map(entry => entry.id === order.id ? { ...entry, status: "In transit", progress, trackingSince: elapsedTime(scenario, Date.parse(time)), updated: time, history: [...entry.history, update] } : entry),
          vehicles: scenario.vehicles.map(entry => entry.id === order.vehicleId ? { ...entry, location: point, area: "Simulated corridor", updated: time } : entry),
          events: [update, ...scenario.events],
        },
        message: update.title,
      };
    }
    case "replan": return replan(scenario, operationId, alternatives, newAlert, addAlert);
    case "reject-plan": return rejectRevisedPlan(scenario);
    case "approve-plan": return approveRevisedPlan(scenario);
  }
}
