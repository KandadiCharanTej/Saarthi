import { operationId } from "@/data/scenario";
import type { OperationalCommand } from "@/lib/api-contract";
import { BLOCKAGE_PROXIMITY_KM } from "@/lib/config";
import { distanceKm, getResource, resourceTotals, stockLevels } from "@/lib/operations";
import { candidateRoutes } from "@/lib/routing";
import { addAlert, applyRoadRestriction, newAlert, simulate } from "@/lib/simulation";
import type { OperationalEvent, Scenario } from "@/types/operations";
import { seedScenario } from "@/server/db/seed";
import { changeClock, freezePositions } from "@/lib/tracking";
import { routeFeasible } from "@/lib/routing";
import type { DeliveryRoute } from "@/types/operations";
import { operationalCommands, type Result } from "./commands";
import { nextId, runCoordination } from "./coordination";
import { changeOrderState } from "./orders";

type Mutation = { scenario: Scenario; result: Result; payload?: unknown };
type ExtractAction<T extends OperationalCommand["action"]> = Extract<OperationalCommand, { action: T }>;
const success = (message: string, id?: string): Result => ({ ok: true, message, id });
const fail = (scenario: Scenario, message: string): Mutation => ({ scenario, result: { ok: false, message } });
const inCollection = <T extends { id: string }>(collection: readonly T[], id: string) => collection.find(entry => entry.id === id);

function audit(scenario: Scenario, command: OperationalCommand, previous: unknown, next: unknown, result: Result): Scenario {
  const entityId = result.ok ? result.id : undefined;
  const source = command.action === "runSimulation" ? "simulation" : "operator";
  const event: OperationalEvent = {
    id: crypto.randomUUID(), time: new Date().toISOString(), category: command.action, source,
    title: result.message, detail: "Recorded against the shared Saarthi scenario.", entityId,
    previous, next, severity: "Low",
  };
  return { ...scenario, events: [event, ...scenario.events] };
}

function recordResult(scenario: Scenario, command: OperationalCommand, next: Scenario, result: Result, previous?: unknown, after?: unknown): Mutation {
  return result.ok ? { scenario: audit(next, command, previous, after, result), result } : { scenario, result };
}

function shortageAlerts(before: Scenario, next: Scenario) {
  const previous = resourceTotals(before);
  for (const resource of resourceTotals(next)) {
    const old = previous.find(row => row.id === resource.id);
    if (resource.shortage > (old?.shortage ?? 0)) {
      next = addAlert(next, newAlert("Critical supply shortage", `${resource.name} stock gap increased`,
        `${resource.shortage.toLocaleString("en-IN")} ${resource.unit} of outstanding demand lacks eligible stock.`, "High", resource.id));
    }
  }
  return next;
}

function executeTelemetry(scenario: Scenario, command: ExtractAction<"reportTelemetry">): Mutation {
  const vehicle = inCollection(scenario.vehicles, command.vehicleId);
  if (!vehicle) return fail(scenario, "Vehicle does not exist.");
  const time = new Date().toISOString();
  const nearbyClosure = scenario.restrictions.find(r => r.active && distanceKm(command.location, r.location) < BLOCKAGE_PROXIMITY_KM);
  const updatedVehicles = scenario.vehicles.map(entry => entry.id === vehicle.id ? {
    ...entry, location: command.location, area: command.area ?? entry.area, updated: time,
  } : entry);
  let next: Scenario = { ...scenario, vehicles: updatedVehicles };
  const activeOrder = scenario.orders.find(order => order.vehicleId === vehicle.id && ["Dispatched", "In transit", "Delayed"].includes(order.status));
  if (activeOrder && nearbyClosure) {
    next = addAlert({
      ...next,
      orders: scenario.orders.map(order => order.id === activeOrder.id ? {
        ...order, status: "Replanning required" as const, resumeStatus: "In transit" as const, updated: time,
        history: [...order.history, { id: crypto.randomUUID(), title: "Telemetry blockage detected", detail: `${vehicle.id} entered restricted zone near ${nearbyClosure.name}.`, time, severity: "Critical" as const }],
      } : order),
    }, newAlert("Road blockage", `${vehicle.id} near ${nearbyClosure.name}`, `${activeOrder.id} flagged for route diversion after telemetry update.`, "Critical", activeOrder.id));
  } else if (activeOrder && activeOrder.status === "Dispatched") {
    next = {
      ...next,
      orders: scenario.orders.map(order => order.id === activeOrder.id ? {
        ...order, status: "In transit" as const, updated: time,
        history: [...order.history, { id: crypto.randomUUID(), title: "In transit", detail: command.note || "Simulated GPS telemetry confirmed movement.", time, severity: "Low" as const }],
      } : order),
    };
  }
  const msg = nearbyClosure ? `${vehicle.id} entered closure (${nearbyClosure.name})` : `${vehicle.id} telemetry updated`;
  return recordResult(scenario, command, next, success(msg, vehicle.id), vehicle.location, command.location);
}

function executeAdjustInventory(scenario: Scenario, command: ExtractAction<"adjustInventory">): Mutation {
  const supplier = inCollection(scenario.suppliers, command.id);
  if (!supplier) return fail(scenario, "Supplier does not exist.");
  const levels = stockLevels(scenario, supplier.id, command.resource);
  const total = levels.total + command.delta;
  if (total < levels.reserved || total > 1_000_000) return fail(scenario, "Adjustment must preserve reservations and a stock total within the supported range.");
  const updated = execute(scenario, { action: "saveInventory", id: supplier.id, value: { resource: command.resource, total } });
  return updated.result.ok ? { ...updated, result: success("Stock adjusted", supplier.id) } : updated;
}

function executePlanRoutes(scenario: Scenario, command: ExtractAction<"planRoutes">, external?: DeliveryRoute[]): Mutation {
  const supplier = inCollection(scenario.suppliers, command.supplierId);
  const camp = inCollection(scenario.camps, command.campId);
  if (!supplier || !camp) return fail(scenario, "Warehouse or relief camp does not exist.");
  const real = external?.filter(route => route.source === "external" && route.supplierId === supplier.id && route.campId === camp.id && routeFeasible(route, scenario.restrictions));
  const routes = (real?.length ? real : candidateRoutes(scenario, supplier.id, camp.id)).map(route =>
    scenario.routes.find(entry => entry.id === route.id) ??
    scenario.routes.find(entry => entry.supplierId === route.supplierId && entry.campId === route.campId &&
      entry.status === route.status && entry.segments?.join("|") === route.segments?.join("|")) ?? route);
  if (!routes.length) return fail(scenario, "No feasible route exists in the simulated road network.");
  const next = { ...scenario, routes: [...scenario.routes, ...routes.filter(route => !inCollection(scenario.routes, route.id))] };
  const mutation = recordResult(scenario, command, next, success(`${routes.length} ${real?.length ? "OSRM road" : "simulated"} route candidates`, routes[0].id), undefined, routes.map(route => route.id));
  return { ...mutation, payload: routes };
}

function executeRemove(scenario: Scenario, command: ExtractAction<"remove">): Mutation {
  const key = { region: "regions", camp: "camps", request: "requests", supplier: "suppliers", vehicle: "vehicles" } as const;
  const collection = scenario[key[command.entity]];
  const previous = collection.find(entry => entry.id === command.id);
  if (!previous) return fail(scenario, "Record does not exist.");
  const id = command.id;
  const linked = command.entity === "region" ? scenario.incidents.some(incident => incident.regionIds.includes(id)) || scenario.camps.some(camp => camp.regionId === id)
    : command.entity === "camp" ? scenario.requests.some(request => request.campId === id) || scenario.routes.some(route => route.campId === id)
    : command.entity === "request" ? scenario.orders.some(order => order.requestId === id)
    : command.entity === "supplier" ? scenario.orders.some(order => order.supplierId === id) || scenario.routes.some(route => route.supplierId === id)
    : scenario.orders.some(order => order.vehicleId === id || order.suggestedVehicleId === id) || scenario.routes.some(route => route.vehicleId === id);
  if (linked) return fail(scenario, "This record is referenced by other operational records.");
  return recordResult(scenario, command, { ...scenario, [key[command.entity]]: collection.filter(entry => entry.id !== id) }, success("Record removed", id), previous, null);
}

function executeSimulation(scenario: Scenario, command: ExtractAction<"runSimulation">, external?: DeliveryRoute[]): Mutation {
  const baseline = ["road-block", "vehicle-breakdown", "delivery-delay", "replan"].includes(command.event.type) ? freezePositions(scenario, Date.now()) : scenario;
  const change = simulate(baseline, command.event, command.incidentId ?? operationId, external);
  if (change.scenario === baseline) return fail(scenario, change.message);
  const createdEvent = change.scenario.events.find(event => !scenario.events.some(previous => previous.id === event.id));
  const result = success(change.message, createdEvent?.entityId);
  const previous = {
    orders: scenario.orders.filter(order => change.scenario.orders.find(entry => entry.id === order.id) !== order).map(order => ({ id: order.id, status: order.status })),
    incident: command.incidentId ? inCollection(scenario.incidents, command.incidentId) : undefined,
  };
  return recordResult(scenario, command, shortageAlerts(scenario, change.scenario), result, previous, command.event);
}

function executeGeographyCrud(scenario: Scenario, command: OperationalCommand): Mutation | undefined {
  if (command.action === "saveRegion") {
    const previous = command.id ? inCollection(scenario.regions, command.id) : undefined;
    if (command.id && !previous) return fail(scenario, "Affected region does not exist.");
    const record = { ...command.value, id: command.id ?? nextId(scenario.regions, "REG-", 2) };
    return recordResult(scenario, command, { ...scenario, regions: [...scenario.regions.filter(entry => entry.id !== record.id), record] }, success("Affected region saved", record.id), previous, record);
  }
  if (command.action === "saveCamp") {
    const previous = command.id ? inCollection(scenario.camps, command.id) : undefined;
    if (command.id && !previous) return fail(scenario, "Relief camp does not exist.");
    const incident = inCollection(scenario.incidents, command.value.incidentId);
    if (!incident?.regionIds.includes(command.value.regionId)) return fail(scenario, "Choose a region linked to the selected incident.");
    if (previous && (previous.regionId !== command.value.regionId || previous.incidentId !== command.value.incidentId) &&
      scenario.requests.some(request => request.campId === previous.id)) return fail(scenario, "This camp has requests and cannot be moved to another incident or region.");
    const record = { ...command.value, id: command.id ?? nextId(scenario.camps, "CAMP-", 2) };
    return recordResult(scenario, command, { ...scenario, camps: [...scenario.camps.filter(entry => entry.id !== record.id), record] }, success("Relief camp saved", record.id), previous, record);
  }
  if (command.action === "saveRestriction") {
    const previous = command.id ? inCollection(scenario.restrictions, command.id) : undefined;
    if (command.id && !previous) return fail(scenario, "Road restriction does not exist.");
    if (command.value.segmentId && !scenario.routes.some(route => route.segments?.includes(command.value.segmentId!))) return fail(scenario, "The selected road segment does not exist.");
    const record = { ...command.value, id: command.id ?? crypto.randomUUID(), created: previous?.created ?? new Date().toISOString(), source: "simulation" as const };
    const result = applyRoadRestriction(scenario, record);
    return recordResult(scenario, command, result.scenario, success(result.message, record.id), previous, record);
  }
  if (command.action === "createOrder" && command.id) {
    const order = inCollection(scenario.orders, command.id);
    if (!order) return fail(scenario, "Relief order does not exist.");
    if (order.status !== "Draft") return fail(scenario, "Only draft orders can be edited.");
    const validation = operationalCommands(scenario).getState().createOrder(command.value);
    if (!validation.ok) return { scenario, result: validation };
    const record = { ...order, ...command.value, routeId: undefined, suggestedVehicleId: undefined, updated: new Date().toISOString() };
    return recordResult(scenario, command, { ...scenario, orders: scenario.orders.map(entry => entry.id === order.id ? record : entry) }, success("Draft order updated", order.id), order, record);
  }
  return undefined;
}

function executeEntityService(scenario: Scenario, command: OperationalCommand): Mutation {
  const service = operationalCommands(scenario, "incidentId" in command ? command.incidentId : operationId);
  const actions = service.getState();
  let result: Result;
  let previous: unknown;
  let entity: typeof scenario.incidents | typeof scenario.requests | typeof scenario.suppliers | typeof scenario.vehicles | typeof scenario.orders | undefined;
  switch (command.action) {
    case "saveIncident":
      if (command.id && !inCollection(scenario.incidents, command.id)) return fail(scenario, "Incident does not exist.");
      if (new Set(command.value.regionIds).size !== command.value.regionIds.length || command.value.regionIds.some(id => !inCollection(scenario.regions, id))) return fail(scenario, "Choose valid and unique regions.");
      if (command.id && scenario.camps.some(camp => camp.incidentId === command.id && !command.value.regionIds.includes(camp.regionId))) return fail(scenario, "A linked camp still belongs to a region you removed.");
      if (command.id && ["Closed", "Contained"].includes(command.value.status) && scenario.orders.some(order => !["Draft", "Pending approval", "Delivered", "Cancelled"].includes(order.status) &&
        scenario.requests.some(request => request.id === order.requestId && request.incidentId === command.id))) return fail(scenario, "Resolve active relief orders before closing this incident.");
      previous = command.id && inCollection(scenario.incidents, command.id);
      result = actions.saveIncident(command.value, command.id);
      entity = service.getState().scenario.incidents;
      break;
    case "saveRequest":
      previous = command.id && inCollection(scenario.requests, command.id);
      if (command.id && !previous) return fail(scenario, "Relief request does not exist.");
      if (!scenario.incidents.find(incident => incident.id === command.value.incidentId && !["Closed", "Contained"].includes(incident.status) &&
        scenario.camps.some(camp => camp.id === command.value.campId && incident.regionIds.includes(camp.regionId) && camp.access !== "Closed"))) return fail(scenario, "Choose a reachable camp in an active incident region.");
      result = actions.saveRequest(command.value, command.id);
      entity = service.getState().scenario.requests;
      break;
    case "saveSupplier":
      previous = command.id && inCollection(scenario.suppliers, command.id);
      if (command.id && !previous) return fail(scenario, "Supplier does not exist.");
      result = actions.saveSupplier(command.value, command.id);
      entity = service.getState().scenario.suppliers;
      break;
    case "saveInventory":
      if (!inCollection(scenario.suppliers, command.id)) return fail(scenario, "Supplier does not exist.");
      previous = stockLevels(scenario, command.id, command.value.resource);
      result = actions.saveInventory(command.id, command.value);
      break;
    case "saveVehicle":
      previous = command.id && inCollection(scenario.vehicles, command.id);
      if (command.id && !previous) return fail(scenario, "Vehicle does not exist.");
      result = actions.saveVehicle(command.value, command.id);
      entity = service.getState().scenario.vehicles;
      break;
    case "createOrder":
      result = actions.createOrder(command.value);
      entity = service.getState().scenario.orders;
      break;
    case "markRead":
      if (command.id && !inCollection(scenario.alerts, command.id)) return fail(scenario, "Alert does not exist.");
      if (!scenario.alerts.some(alert => !alert.read && (!command.id || alert.id === command.id))) return { scenario, result: success("Alerts already read") };
      actions.markRead(command.id);
      return { scenario: service.getState().scenario, result: success("Alerts marked as read", command.id) };
    case "runSwarm": actions.runSwarm(); return { scenario: service.getState().scenario, result: success(service.getState().toast) };
    case "pauseSwarm": actions.pauseSwarm(); return { scenario: service.getState().scenario, result: success(service.getState().toast) };
    case "tickSwarm": {
      const recent = scenario.executions.at(-1);
      if (recent && Date.now() - Date.parse(recent.time) < 510) return { scenario, result: success("") };
      actions.tickSwarm(); return { scenario: service.getState().scenario, result: success(service.getState().toast) };
    }
    case "resetSwarm": actions.resetSwarm(); return { scenario: service.getState().scenario, result: success(service.getState().toast) };
    case "resolveConflict": actions.resolveConflict(); return recordResult(scenario, command, service.getState().scenario, success(service.getState().toast));
    default: return fail(scenario, "Unsupported operation.");
  }
  if (!result.ok) return { scenario, result };
  let next = service.getState().scenario;
  const updated = result.id && entity?.find(entry => entry.id === result.id);
  if (command.action === "saveIncident" && command.value.severity === "Critical") {
    next = addAlert(next, newAlert("Weather warning", `${command.value.name} · critical incident`, command.value.risk || "Review incident conditions and response needs.", "Critical", result.id));
  }
  if (command.action === "saveSupplier" && (!command.value.available || command.value.access === "Closed")) {
    next = addAlert(next, newAlert("Supplier unavailable", `${command.value.name} unavailable`, "Existing commitments are preserved for review. New reservations are disabled.", "High", result.id));
    const affected = next.orders.filter(order => order.supplierId === result.id && !order.stockIssued && ["Approved", "Assigned"].includes(order.status));
    const time = new Date().toISOString();
    next = { ...next, orders: next.orders.map(order => affected.includes(order) ? {
      ...order, status: "Replanning required", resumeStatus: "Assigned", updated: time,
      history: [...order.history, { id: crypto.randomUUID(), time, title: "Warehouse unavailable", detail: "Existing reservation held pending review of an alternate warehouse.", severity: "High" }],
    } : order) };
    for (const order of affected) next = addAlert(next, newAlert("Replanning required", `${order.id} warehouse needs review`, command.value.name, "High", order.id));
  }
  if (["saveSupplier", "saveInventory", "saveRequest"].includes(command.action)) next = shortageAlerts(scenario, next);
  const after = command.action === "saveInventory" ? { resource: getResource(command.value.resource).name, ...stockLevels(next, command.id, command.value.resource) } : updated;
  return recordResult(scenario, command, next, result, previous || undefined, after || undefined);
}

export function execute(scenario: Scenario, command: OperationalCommand, external?: DeliveryRoute[]): Mutation {
  if (command.action === "changeOrder") return changeOrderState(scenario, command.id, command.status, command);
  if (command.action === "runCoordination") return runCoordination(scenario, command.incidentId, command.requestId);
  if (command.action === "resetScenario") return recordResult(scenario, command, seedScenario(), success("Demonstration database reset"), undefined, "Operation SafeReach seed restored");
  if (command.action === "tracking") return recordResult(scenario, command, changeClock(scenario, command.control, command.speed, Date.now()), success(`GPS simulation · ${command.control}`), scenario.tracking, command.control);
  if (command.action === "savePlanning") return recordResult(scenario, command, { ...scenario, planning: command.value }, success("Planning assumptions updated"), scenario.planning, command.value);
  if (command.action === "reportTelemetry") return executeTelemetry(scenario, command);
  if (command.action === "adjustInventory") return executeAdjustInventory(scenario, command);
  if (command.action === "planRoutes") return executePlanRoutes(scenario, command, external);
  if (command.action === "remove") return executeRemove(scenario, command);
  if (command.action === "runSimulation") return executeSimulation(scenario, command, external);
  return executeGeographyCrud(scenario, command) ?? executeEntityService(scenario, command);
}
