import { distanceKm, metrics, orderContext, orderWeight, percent, requestProgress, reserveStatuses, resourceTotals, routeDistance, stockLevels } from "@/lib/operations";
import { optimise, rankSuppliers, rankVehicles } from "@/lib/planning";
import { bestRoute, candidateRoutes, routeFeasible } from "@/lib/routing";
import { elapsedTime } from "@/lib/tracking";
import type { Alert, DeliveryRoute, ReliefOrder, Scenario } from "@/types/operations";

/**
 * Pure replanning and diversion approval helpers used when road closures,
 * vehicle breakdowns, or supplier interruptions disrupt active orders.
 */

function findAlternativeSupplierAndRoute(
  scenario: Scenario,
  order: ReliefOrder,
  proposedStock: Map<string, number>,
): { route?: DeliveryRoute; supplierId: string } {
  const { camp, supplier, request } = orderContext(scenario, order);
  if (!camp || !supplier || !request || order.stockIssued) return { supplierId: order.supplierId };

  const primary = order.items[0];
  const alternatives = rankSuppliers(scenario, request, primary.resource, primary.quantity)
    .filter(candidate => candidate.supplierId !== supplier.id);

  for (const candidate of alternatives) {
    const hasAllItems = order.items.every(item => {
      const key = `${candidate.supplierId}/${item.resource}`;
      return stockLevels(scenario, candidate.supplierId, item.resource).available - (proposedStock.get(key) ?? 0) >= item.quantity;
    });
    if (!hasAllItems) continue;
    const viable = bestRoute(scenario, candidate.supplierId, camp.id);
    if (viable) return { route: viable, supplierId: candidate.supplierId };
  }
  return { supplierId: supplier.id };
}

function buildPlanSnapshots(
  scenario: Scenario,
  operationId: string,
  impacted: ReliefOrder[],
  changes: { original?: DeliveryRoute; revised: DeliveryRoute }[],
  proposedVehicles: Set<string>,
) {
  const counts = metrics(scenario, operationId);
  const demand = scenario.requests.filter(request => request.incidentId === operationId);
  const scoped = demand.map(request => requestProgress(scenario, request.id));
  const fulfilment = percent(scoped.reduce((total, row) => total + row.delivered, 0), scoped.reduce((total, row) => total + row.required, 0));
  const utilisation = percent(counts.engaged.length, scenario.vehicles.length);
  const supply = optimise(scenario, operationId);
  const sharedStats = {
    fulfilment,
    utilisation,
    shortage: supply.unfulfilled,
    resources: resourceTotals(scenario).map(row => ({
      resource: row.id,
      shortage: row.shortage,
      committed: impacted.flatMap(order => order.items).filter(item => item.resource === row.id).reduce((sum, item) => sum + item.quantity, 0),
    })),
    criticalServed: demand.filter(request => request.priority === "Critical" && requestProgress(scenario, request.id).status === "Fulfilled").length,
  };

  const first = changes[0];
  const original = {
    name: first.original?.name ?? "Previous delivery plan",
    routeId: first.original?.id ?? "",
    minutes: changes.reduce((sum, pair) => sum + (pair.original?.minutes ?? 0), 0),
    kilometers: changes.reduce((sum, pair) => sum + (pair.original?.kilometers ?? routeDistance(pair.original?.path ?? [])), 0),
    vehicles: impacted.filter(order => order.vehicleId).length,
    ...sharedStats,
  };
  const revised = {
    name: first.revised.name,
    routeId: first.revised.id,
    minutes: changes.reduce((sum, pair) => sum + pair.revised.minutes, 0),
    kilometers: changes.reduce((sum, pair) => sum + (pair.revised.kilometers ?? routeDistance(pair.revised.path)), 0),
    vehicles: proposedVehicles.size,
    ...sharedStats,
  };
  return { original, revised };
}

export function replan(
  scenario: Scenario,
  operationId: string,
  alternatives: DeliveryRoute[],
  createAlert: (category: Alert["category"], title: string, detail: string, severity: Alert["severity"], entityId?: string) => Alert,
  attachAlert: (target: Scenario, alert: Alert) => Scenario,
): { scenario: Scenario; message: string } {
  const impacted = scenario.orders.filter(order =>
    ["Replanning required", "Blocked"].includes(order.status) &&
    scenario.requests.some(request => request.id === order.requestId && request.incidentId === operationId),
  );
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
    const external = alternatives.find(route =>
      route.source === "external" && route.supplierId === warehouse && route.campId === camp.id &&
      distanceKm(position && order.stockIssued ? position : supplier.location, route.path[0]) < 0.6 &&
      routeFeasible(route, scenario.restrictions),
    );
    let route = external ?? (position && order.stockIssued
      ? candidateRoutes(scenario, warehouse, camp.id, 1, position)[0]
      : bestRoute(scenario, warehouse, camp.id));

    if (!order.stockIssued && (!supplier.available || supplier.access === "Closed" || !route)) {
      const alt = findAlternativeSupplierAndRoute(scenario, order, proposedStock);
      route = alt.route;
      warehouse = alt.supplierId;
    }
    if (!route) { unresolved.push(order.id); continue; }

    const ranked = rankVehicles(scenario, warehouse, order.items, route, proposedVehicles);
    const available = vehicle ?? (position
      ? [...ranked].sort((a, b) => distanceKm(a.vehicle.location, position) - distanceKm(b.vehicle.location, position))[0]?.vehicle
      : ranked[0]?.vehicle);
    if (!available) { unresolved.push(order.id); continue; }

    proposedVehicles.add(available.id);
    if (!routes.some(entry => entry.id === route.id)) routes.push(route);
    if (warehouse !== supplier.id) {
      for (const item of order.items) {
        const key = `${warehouse}/${item.resource}`;
        proposedStock.set(key, (proposedStock.get(key) ?? 0) + item.quantity);
      }
    }
    assignments.push({
      orderId: order.id,
      routeId: route.id,
      vehicleId: available.id,
      supplierId: warehouse,
      resumeStatus: order.stockIssued ? "In transit" : "Assigned",
    });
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
    return {
      scenario: attachAlert(
        { ...scenario, orders, comparison: undefined },
        createAlert("Replanning required", "No feasible revised delivery", "Verify road access and compatible replacement vehicles.", "High", impacted[0]?.id),
      ),
      message: "No feasible revised delivery. Affected orders remain blocked.",
    };
  }

  const { original, revised } = buildPlanSnapshots(scenario, operationId, impacted, changes, proposedVehicles);
  return {
    scenario: attachAlert(
      { ...scenario, routes, comparison: { original, revised, approved: false, assignments, impacted: impacted.length, unresolved }, conflictResolved: false },
      createAlert("Approval required", "Exercise diversion ready for review", `${assignments.length} proposed delivery changes, ${unresolved.length} unresolved.`, "High", revised.routeId),
    ),
    message: "Revised plan ready for approval",
  };
}

export function approveRevisedPlan(scenario: Scenario): { scenario: Scenario; message: string } {
  const comparison = scenario.comparison;
  if (!comparison || comparison.approved || comparison.rejected) {
    return { scenario, message: "There is no revised plan awaiting approval." };
  }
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
      (order.vehicleId === vehicle.id
        ? ["Assigned", "In transit"].includes(vehicle.status)
        : ["Available", "Delivered"].includes(vehicle.status) && !scenario.orders.some(entry => entry.vehicleId === vehicle.id && reserveStatuses.includes(entry.status)))
    );
  });

  if (!valid || (!assignments.length && !scenario.routes.some(route => route.id === comparison.revised.routeId && routeFeasible(route, scenario.restrictions)))) {
    return { scenario, message: "The proposed diversion is no longer feasible. Generate a fresh plan." };
  }

  const event = {
    id: crypto.randomUUID(),
    time: new Date().toISOString(),
    title: "Exercise diversion approved",
    detail: "Human operator approved the demonstration route plan.",
    severity: "Low" as const,
    entityId: comparison.revised.routeId,
  };

  return {
    scenario: {
      ...scenario,
      comparison: { ...comparison, approved: true },
      conflictResolved: true,
      events: [event, ...scenario.events],
      workflows: scenario.workflows?.map(workflow => workflow.id === comparison.workflowId ? { ...workflow, status: "Completed", summary: event.title } : workflow),
      orders: scenario.orders.map(order => {
        const assignment = assignments.find(entry => entry.orderId === order.id);
        return assignment ? {
          ...order,
          routeId: assignment.routeId,
          supplierId: assignment.supplierId ?? order.supplierId,
          vehicleId: assignment.vehicleId,
          status: assignment.resumeStatus,
          resumeStatus: undefined,
          progress: order.stockIssued ? 0 : order.progress,
          updated: event.time,
          trackingSince: elapsedTime(scenario, Date.parse(event.time)),
          etaMinutes: scenario.routes.find(route => route.id === assignment.routeId)?.minutes ?? order.etaMinutes,
          history: [...order.history, { ...event, id: crypto.randomUUID(), entityId: order.id }],
        } : order;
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

export function rejectRevisedPlan(scenario: Scenario): { scenario: Scenario; message: string } {
  const comparison = scenario.comparison;
  if (!comparison || comparison.approved || comparison.rejected) {
    return { scenario, message: "There is no revised plan awaiting review." };
  }
  const event = {
    id: crypto.randomUUID(),
    time: new Date().toISOString(),
    title: "Revised plan rejected",
    detail: "Existing operations remain in review.",
    severity: "High" as const,
    workflowId: comparison.workflowId,
  };
  return {
    scenario: {
      ...scenario,
      comparison: { ...comparison, rejected: true },
      events: [event, ...scenario.events],
      workflows: scenario.workflows?.map(workflow => workflow.id === comparison.workflowId ? { ...workflow, status: "Replanning required", summary: event.title } : workflow),
      alerts: scenario.alerts.map(alert => alert.entityId === comparison.revised.routeId && alert.category === "Approval required" ? { ...alert, read: true } : alert),
    },
    message: event.title,
  };
}
