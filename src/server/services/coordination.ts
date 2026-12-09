import { optimise } from "@/lib/planning";
import { addAlert, newAlert } from "@/lib/simulation";
import type { OperationalEvent, ReliefOrder, Scenario, WorkflowRun } from "@/types/operations";
import type { Result } from "./commands";

export function nextId(records: { id: string }[], prefix: string, digits = 3, initial = 1) {
  const maximum = records.reduce((value, record) => {
    const suffix = record.id.startsWith(prefix) ? Number(record.id.slice(prefix.length)) : NaN;
    return Number.isInteger(suffix) ? Math.max(value, suffix) : value;
  }, initial - 1);
  return prefix + String(maximum + 1).padStart(digits, "0");
}

export function runCoordination(scenario: Scenario, incidentId: string, requestId?: string, reviewed?: { workflow: WorkflowRun; plan: ReturnType<typeof optimise>; reviewNotes?: Map<string, string> }): { scenario: Scenario; result: Result; payload?: unknown } {
  const incident = scenario.incidents.find(entry => entry.id === incidentId);
  if (!incident || ["Closed", "Contained"].includes(incident.status) || (requestId && !scenario.requests.some(request => request.id === requestId && request.incidentId === incidentId))) {
    return { scenario, result: { ok: false, message: "Choose an active incident and a request that belongs to it." } };
  }
  const pending = scenario.orders.filter(order => order.status === "Pending approval");
  const scopedPending = pending.filter(order => scenario.requests.some(request => request.id === order.requestId && request.incidentId === incidentId &&
    (!requestId || request.id === requestId)) && order.workflowId);
  if (scopedPending.length) {
    return { scenario, result: { ok: false, message: "Review or cancel the existing coordination proposals before generating another plan for this scope." } };
  }
  const proposal = reviewed?.plan ?? optimise(scenario, incidentId, requestId);
  const workflowId = reviewed?.workflow.id ?? `WF-${crypto.randomUUID().slice(0, 10)}`;
  const time = new Date().toISOString();
  const orders = [...scenario.orders];
  const routes = [...scenario.routes];
  const events: OperationalEvent[] = [];
  const orderIds: string[] = [];
  for (const delivery of proposal.deliveries) {
    if (!routes.some(route => route.id === delivery.route.id)) routes.push(delivery.route);
    const id = nextId(orders, "REL-");
    const event: OperationalEvent = { id: crypto.randomUUID(), time, title: `${id} · delivery proposed`, detail: delivery.reasons.join(" "),
      severity: delivery.priority, source: "coordination", entityId: id, category: "allocation.proposed", workflowId,
      next: { vehicleId: delivery.vehicle.id, routeId: delivery.route.id, supplierId: delivery.supplierId, items: delivery.items } };
    const order: ReliefOrder = {
      id, requestId: delivery.requestId, supplierId: delivery.supplierId, suggestedVehicleId: delivery.vehicle.id, routeId: delivery.route.id,
      priority: delivery.priority, items: delivery.items, status: "Pending approval", etaMinutes: delivery.route.minutes,
      created: time, updated: time, workflowId, history: [event],
      reviewNote: reviewed?.reviewNotes?.get(delivery.vehicle.id),
    };
    orders.push(order);
    events.push(event);
    orderIds.push(id);
  }
  const status = orders.length !== scenario.orders.length ? "Awaiting approval" : proposal.unfulfilled ? "Failed" : "Completed";
  const summary = orderIds.length
    ? `${orderIds.length} proposals · ${proposal.allocated.toLocaleString("en-IN")} planned units · ${proposal.unfulfilled.toLocaleString("en-IN")} unallocated.`
    : proposal.unfulfilled ? "No feasible delivery for outstanding demand. Review stock, fleet capacity, and road access." : "No unallocated demand in this scope.";
  const workflow: WorkflowRun = { ...reviewed?.workflow, id: workflowId, incidentId, orderIds, status, time: reviewed?.workflow.time ?? time, summary };
  const event: OperationalEvent = { id: crypto.randomUUID(), title: "Coordination plan calculated", detail: summary, time,
    severity: status === "Failed" ? "High" : "Medium", source: "coordination", entityId: incidentId, category: "workflow.run", workflowId, next: status };
  let next: Scenario = { ...scenario, orders, routes, workflows: [...(scenario.workflows ?? []).filter(entry => entry.id !== workflow.id), workflow], events: [event, ...events, ...scenario.events] };
  if (orderIds.length) next = addAlert(next, newAlert("Approval required", `${orderIds.length} proposed relief orders await approval`, summary, "High", orderIds[0]));
  if (status === "Failed") next = addAlert(next, newAlert("Replanning required", "Coordination found no feasible deliveries", summary, "High", incidentId));
  return { scenario: next, result: { ok: true, id: workflowId, message: summary }, payload: { ...proposal, workflow } };
}
