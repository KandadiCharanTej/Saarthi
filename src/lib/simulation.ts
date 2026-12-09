import { bestRoute, candidateRoutes, routeFeasible, segmentId } from "@/lib/routing";
import { distanceKm, metrics, orderContext, orderWeight, percent, requestProgress, reserveStatuses, resourceTotals, routeDistance, stockLevels } from "@/lib/operations";
import { optimise, rankSuppliers, rankVehicles } from "@/lib/planning";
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
      ...order, vehicleId: undefined, status: "Replanning required" as const, resumeStatus,
      history: [...order.history, { id: crypto.randomUUID(), title: "Vehicle reassignment required", detail: `${id} · ${status}`, time: new Date().toISOString(), severity: "High" as const }],
    };
  });
  const routes = scenario.routes.map(route => route.vehicleId === id ? { ...route, vehicleId: undefined } : route);
  return { ...scenario, vehicles, orders, routes };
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
      const restriction = { id: crypto.randomUUID(), name: route.name, location, reason: "Exercise road closure", active: true,
        segmentId: segmentId(a, b), severity: "Critical" as const, created: new Date().toISOString(), source: "simulation" as const };
      return applyRoadRestriction(scenario, restriction);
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
      return finish({ ...scenario, orders, comparison: undefined, suppliers: scenario.suppliers.map(row => row.id === supplier.id ? { ...row, available: false, updated: time } : row) },
        newAlert("Supplier unavailable", `${supplier.name} disabled in the exercise`, `${affected.length} reserved shipments require reassessment.`, "High", supplier.id));
    }
    case "delivery-delay": {
      const order = scenario.orders.find(row => row.id === event.orderId && row.stockIssued && ["Dispatched", "In transit"].includes(row.status));
      if (!order) return unchanged("Choose a dispatched delivery.");
      const time = Date.now();
      const route = scenario.routes.find(row => row.id === order.routeId);
      const progress = route && scenario.tracking ? track(scenario, order, route, time).progress : order.progress;
      const alert = newAlert("Delivery delay", `${order.id} delayed by ${event.minutes} min`, "The exercise ETA increased; assigned cargo remains committed.", "High", order.id);
      return finish({ ...freezePositions(scenario, time), orders: scenario.orders.map(row => row.id === order.id ? {
        ...row, status: "Delayed", etaMinutes: row.etaMinutes + event.minutes, progress, trackingSince: elapsedTime(scenario, time),
        updated: alert.time, history: [...row.history, alert],
      } : row) }, alert);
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
    case "delivery-progress": {
      const order = scenario.orders.find(entry => entry.id === event.orderId);
      if (!order || !order.stockIssued || !["Dispatched", "In transit"].includes(order.status)) return unchanged("Choose an active dispatched order.");
      const route = scenario.routes.find(entry => entry.id === order.routeId);
      if (!route || !routeFeasible(route, scenario.restrictions) || !order.vehicleId) return unchanged("The delivery requires a feasible route and assigned vehicle.");
      const baseline = scenario.tracking ? track(scenario, order, route, Date.now()).progress : order.progress ?? 0;
      if (baseline >= 95) return unchanged("Confirm receipt in Relief Operations to complete this delivery.");
      const progress = Math.min(95, baseline + 25);
      const point = interpolate(route.path, progress / 100);
      const time = new Date().toISOString();
      const update = { id: crypto.randomUUID(), time, title: `${order.id} · delivery progress`, detail: `Simulated position advanced to ${progress}% of the route.`, severity: "Low" as const, entityId: order.id };
      return { scenario: { ...scenario, orders: scenario.orders.map(entry => entry.id === order.id ? { ...entry, status: "In transit", progress, trackingSince: elapsedTime(scenario, Date.parse(time)), updated: time, history: [...entry.history, update] } : entry),
        vehicles: scenario.vehicles.map(entry => entry.id === order.vehicleId ? { ...entry, location: point, area: "Simulated corridor", updated: time } : entry), events: [update, ...scenario.events] }, message: update.title };
    }
    case "replan":
      return replan(scenario, operationId, alternatives);
    case "reject-plan": {
      const comparison = scenario.comparison;
      if (!comparison || comparison.approved || comparison.rejected) return unchanged("There is no revised plan awaiting review.");
      const event = { id: crypto.randomUUID(), time: new Date().toISOString(), title: "Revised plan rejected", detail: "Existing operations remain in review.", severity: "High" as const, workflowId: comparison.workflowId };
      return { scenario: { ...scenario, comparison: { ...comparison, rejected: true }, events: [event, ...scenario.events],
        workflows: scenario.workflows?.map(workflow => workflow.id === comparison.workflowId ? { ...workflow, status: "Replanning required", summary: event.title } : workflow),
        alerts: scenario.alerts.map(alert => alert.entityId === comparison.revised.routeId && alert.category === "Approval required" ? { ...alert, read: true } : alert),
      }, message: event.title };
    }
    case "approve-plan": {
      const comparison = scenario.comparison;
      if (!comparison || comparison.approved || comparison.rejected) return unchanged("There is no revised plan awaiting approval.");
      const assignments = comparison.assignments ?? [];
      const spending = new Map<string, number>();
      const valid = assignments.every(assignment => {
        const order = scenario.orders.find(entry => entry.id === assignment.orderId);
        const route = scenario.routes.find(entry => entry.id === assignment.routeId);
        const vehicle = scenario.vehicles.find(entry => entry.id === assignment.vehicleId);
        if (!order || !vehicle || !route || !routeFeasible(route, scenario.restrictions) || orderWeight(order) > vehicle.capacity) return false;
        const { camp } = orderContext(scenario, order);
        const supplierId = assignment.supplierId ?? order.supplierId;
        if (route.supplierId !== supplierId || route.campId !== camp?.id || camp.access === "Closed") return false;
        if (supplierId !== order.supplierId) {
          if (order.stockIssued) return false;
          for (const item of order.items) {
            const key = `${supplierId}/${item.resource}`;
            const needed = (spending.get(key) ?? 0) + item.quantity;
            if (needed > stockLevels(scenario, supplierId, item.resource).available) return false;
            spending.set(key, needed);
          }
        } else if (!order.stockIssued && !scenario.suppliers.some(supplier => supplier.id === supplierId && supplier.available && supplier.access !== "Closed")) {
          return false;
        }
        return (
          ["Replanning required", "Blocked"].includes(order.status) &&
          (order.vehicleId === vehicle.id ? ["Assigned", "In transit"].includes(vehicle.status) :
            ["Available", "Delivered"].includes(vehicle.status) && !scenario.orders.some(entry => entry.vehicleId === vehicle.id && reserveStatuses.includes(entry.status)))
        );
      });
      if (!valid || (!assignments.length && !scenario.routes.some(route => route.id === comparison.revised.routeId && routeFeasible(route, scenario.restrictions)))) {
        return unchanged("The proposed diversion is no longer feasible. Generate a fresh plan.");
      }
      const event = {
        id: crypto.randomUUID(), time: new Date().toISOString(), title: "Exercise diversion approved",
        detail: "Human operator approved the demonstration route plan.", severity: "Low" as const, entityId: comparison.revised.routeId,
      };
      return {
        scenario: {
          ...scenario, comparison: { ...comparison, approved: true }, conflictResolved: true, events: [event, ...scenario.events],
          workflows: scenario.workflows?.map(workflow => workflow.id === comparison.workflowId ? { ...workflow, status: "Completed", summary: event.title } : workflow),
          orders: scenario.orders.map(order => {
            const assignment = assignments.find(entry => entry.orderId === order.id);
            return assignment ? { ...order, routeId: assignment.routeId, supplierId: assignment.supplierId ?? order.supplierId, vehicleId: assignment.vehicleId, status: assignment.resumeStatus,
              resumeStatus: undefined, progress: order.stockIssued ? 0 : order.progress, updated: event.time,
              trackingSince: elapsedTime(scenario, Date.parse(event.time)),
              etaMinutes: scenario.routes.find(route => route.id === assignment.routeId)?.minutes ?? order.etaMinutes,
              history: [...order.history, { ...event, id: crypto.randomUUID(), entityId: order.id }] } : order;
          }),
          vehicles: scenario.vehicles.map(vehicle => {
            const assignment = assignments.find(entry => entry.vehicleId === vehicle.id);
            return assignment ? { ...vehicle, status: assignment.resumeStatus === "Assigned" ? "Assigned" : "In transit", updated: event.time } : vehicle;
          }),
          alerts: scenario.alerts.map(alert => alert.category === "Approval required" && alert.entityId === comparison.revised.routeId ? { ...alert, read: true } : alert),
        },
        message: event.title,
      };
    }
  }
}

export function applyRoadRestriction(scenario: Scenario, restriction: Scenario["restrictions"][number]) {
  const restrictions = [...scenario.restrictions.filter(entry => entry.id !== restriction.id), restriction];
  const time = new Date().toISOString();
  const updatedRoutes = scenario.routes.map(route => {
    const wasAccessible = route.status !== "Blocked";
    if (wasAccessible && !routeFeasible(route, restrictions)) return { ...route, status: "Blocked" as const, risk: "Critical" as const, restriction: restriction.reason, avoids: restriction.location, updated: time };
    if (!restriction.active && !wasAccessible && routeFeasible({ ...route, status: "Proposed" }, restrictions)) {
      return { ...route, status: "Proposed" as const, risk: "Medium" as const, restriction: "Restriction lifted in the exercise", avoids: undefined, updated: time };
    }
    return route;
  });
  const blocked = new Set(updatedRoutes.filter(route => route.status === "Blocked").map(route => route.id));
  const impacted = scenario.orders.filter(order => order.routeId && blocked.has(order.routeId) && ["Assigned", "Dispatched", "In transit", "Delayed"].includes(order.status));
  const orders = scenario.orders.map(order => !impacted.includes(order) ? order : {
    ...order, status: "Replanning required" as const, resumeStatus: order.stockIssued ? "In transit" as const : "Assigned" as const, updated: time,
    history: [...order.history, { id: crypto.randomUUID(), title: "Replanning required", detail: restriction.reason, time, severity: "High" as const }],
  });
  let next: Scenario = { ...scenario, routes: updatedRoutes, restrictions, orders, comparison: undefined };
  if (restriction.active) next = addAlert(next, newAlert("Road blockage", `${restriction.name} blocked`, `${impacted.length} active orders require replanning.`, "Critical", restriction.id));
  for (const order of impacted) next = addAlert(next, newAlert("Replanning required", `${order.id} requires a diversion`, restriction.reason, "High", order.id));
  return { scenario: next, message: restriction.active ? `${restriction.name} blocked` : `${restriction.name} restriction lifted` };
}

function replan(scenario: Scenario, operationId: string, alternatives: DeliveryRoute[]) {
  const impacted = scenario.orders.filter(order => ["Replanning required", "Blocked"].includes(order.status) &&
    scenario.requests.some(request => request.id === order.requestId && request.incidentId === operationId));
  const blocked = scenario.routes.filter(route => route.status === "Blocked");
  const routes = [...scenario.routes];
  const assignments: NonNullable<Scenario["comparison"]>["assignments"] = [];
  const unresolved: string[] = [];
  const proposedVehicles = new Set<string>();
  const proposedStock = new Map<string, number>();
  const changes: { original?: DeliveryRoute; revised: DeliveryRoute }[] = [];
  for (const order of impacted) {
    const { camp, supplier, request } = orderContext(scenario, order);
    if (!camp || !supplier || !request) { unresolved.push(order.id); continue; }
    const vehicle = scenario.vehicles.find(entry => entry.id === order.vehicleId && ["Assigned", "In transit"].includes(entry.status));
    const previous = scenario.routes.find(route => route.id === order.routeId);
    const position = vehicle?.location ?? (order.stockIssued ? previous?.path[Math.floor(previous.path.length / 2)] : undefined);
    let warehouse = supplier.id;
    const external = alternatives.find(route => route.source === "external" && route.supplierId === warehouse && route.campId === camp.id &&
      distanceKm(position && order.stockIssued ? position : supplier.location, route.path[0]) < 0.6 && routeFeasible(route, scenario.restrictions));
    let route = external ?? (position && order.stockIssued ? candidateRoutes(scenario, warehouse, camp.id, 1, position)[0] : bestRoute(scenario, warehouse, camp.id));
    if (!order.stockIssued && (!supplier.available || supplier.access === "Closed" || !route)) {
      const primary = order.items[0];
      const alternatives = rankSuppliers(scenario, request, primary.resource, primary.quantity).filter(candidate => candidate.supplierId !== supplier.id);
      route = undefined;
      for (const candidate of alternatives) {
        if (!order.items.every(item => {
          const key = `${candidate.supplierId}/${item.resource}`;
          return stockLevels(scenario, candidate.supplierId, item.resource).available - (proposedStock.get(key) ?? 0) >= item.quantity;
        })) continue;
        const viable = bestRoute(scenario, candidate.supplierId, camp.id);
        if (viable) { route = viable; warehouse = candidate.supplierId; break; }
      }
    }
    if (!route) { unresolved.push(order.id); continue; }
    const ranked = rankVehicles(scenario, warehouse, order.items, route, proposedVehicles);
    const available = vehicle ?? (position ? [...ranked].sort((a, b) => distanceKm(a.vehicle.location, position) - distanceKm(b.vehicle.location, position))[0]?.vehicle : ranked[0]?.vehicle);
    if (!available) { unresolved.push(order.id); continue; }
    proposedVehicles.add(available.id);
    if (!routes.some(entry => entry.id === route.id)) routes.push(route);
    if (warehouse !== supplier.id) for (const item of order.items) {
      const key = `${warehouse}/${item.resource}`;
      proposedStock.set(key, (proposedStock.get(key) ?? 0) + item.quantity);
    }
    assignments.push({ orderId: order.id, routeId: route.id, vehicleId: available.id, supplierId: warehouse, resumeStatus: order.stockIssued ? "In transit" : "Assigned" });
    changes.push({ original: previous, revised: route });
  }
  if (!changes.length && !impacted.length && blocked.length) {
    const original = blocked.at(-1)!;
    const revised = bestRoute(scenario, original.supplierId, original.campId);
    if (revised) {
      if (!routes.some(entry => entry.id === revised.id)) routes.push(revised);
      changes.push({ original, revised });
    }
  }
  if (!changes.length) {
    if (!impacted.length) return { scenario, message: "No affected delivery or blocked corridor to replan." };
    const orders = scenario.orders.map(order => unresolved.includes(order.id) ? { ...order, status: "Blocked" as const } : order);
    return { scenario: addAlert({ ...scenario, orders, comparison: undefined }, newAlert("Replanning required", "No feasible revised delivery", "Verify road access and compatible replacement vehicles.", "High", impacted[0]?.id)),
      message: "No feasible revised delivery. Affected orders remain blocked." };
  }
  const counts = metrics(scenario, operationId);
  const demand = scenario.requests.filter(request => request.incidentId === operationId);
  const scoped = demand.map(request => requestProgress(scenario, request.id));
  const fulfilment = percent(scoped.reduce((total, request) => total + request.delivered, 0), scoped.reduce((total, request) => total + request.required, 0));
  const utilised = percent(counts.engaged.length, scenario.vehicles.length);
  const supply = optimise(scenario, operationId);
  const stats = { fulfilment, utilisation: utilised, shortage: supply.unfulfilled,
    resources: resourceTotals(scenario).map(row => ({ resource: row.id, shortage: row.shortage, committed: impacted.flatMap(order => order.items).filter(item => item.resource === row.id).reduce((sum, item) => sum + item.quantity, 0) })),
    criticalServed: demand.filter(request => request.priority === "Critical" && requestProgress(scenario, request.id).status === "Fulfilled").length };
  const first = changes[0];
  const original = { name: first.original?.name ?? "Previous delivery plan", routeId: first.original?.id ?? "", minutes: changes.reduce((sum, pair) => sum + (pair.original?.minutes ?? 0), 0),
    kilometers: changes.reduce((sum, pair) => sum + (pair.original?.kilometers ?? routeDistance(pair.original?.path ?? [])), 0), vehicles: impacted.filter(order => order.vehicleId).length, ...stats };
  const revised = { name: first.revised.name, routeId: first.revised.id, minutes: changes.reduce((sum, pair) => sum + pair.revised.minutes, 0),
    kilometers: changes.reduce((sum, pair) => sum + (pair.revised.kilometers ?? routeDistance(pair.revised.path)), 0), vehicles: proposedVehicles.size, ...stats };
  return { scenario: addAlert({ ...scenario, routes, comparison: { original, revised, approved: false, assignments, impacted: impacted.length, unresolved }, conflictResolved: false },
    newAlert("Approval required", "Exercise diversion ready for review", `${assignments.length} proposed delivery changes, ${unresolved.length} unresolved.`, "High", revised.routeId)), message: "Revised plan ready for approval" };
}
