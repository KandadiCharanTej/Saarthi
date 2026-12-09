import assert from "node:assert/strict";
import { mkdtempSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { commandSchema, type OperationalCommand } from "@/lib/api-contract";
import { orderWeight, requestLevels, stockLevels } from "@/lib/operations";
import { assessDemand, optimise, rankSuppliers, rankVehicles } from "@/lib/planning";
import { bestRoute, candidateRoutes, findPaths, routeFeasible, segmentId } from "@/lib/routing";
import { simulate } from "@/lib/simulation";
import { getOperationWorkflow } from "@/lib/workflow-stage";
import { operationId } from "@/data/scenario";
import { ScenarioRepository } from "@/server/db/repository";
import { seedScenario } from "@/server/db/seed";
import { execute } from "@/server/services/execute";
import { triggerFor } from "@/server/services/swarm";
import type { OrderStatus, Scenario } from "@/types/operations";

function step(scenario: Scenario, command: OperationalCommand) {
  const response = execute(scenario, commandSchema.parse(command));
  assert.ok(response.result.ok, response.result.message);
  return { ...response, id: response.result.id! };
}
function request(scenario: Scenario, quantity = 2200) {
  return step(scenario, { action: "saveRequest", value: { incidentId: operationId, campId: "CAMP-01", priority: "Critical",
    items: [{ resource: "water", quantity }] } });
}
function draft(scenario: Scenario, requestId: string, quantity = 1000, supplierId = "SUP-02") {
  const created = step(scenario, { action: "createOrder", value: { requestId, supplierId, priority: "Critical", etaMinutes: 45,
    items: [{ resource: "water", quantity }] } });
  return change(created.scenario, created.id, "Pending approval");
}
function change(scenario: Scenario, id: string, status: OrderStatus, vehicleId?: string) {
  return step(scenario, { action: "changeOrder", id, status, vehicleId });
}

test("reserves atomically, rejects competing approval, releases cancellation, and protects request quantities", () => {
  const demand = request(seedScenario());
  const first = draft(demand.scenario, demand.id);
  const second = draft(first.scenario, demand.id);
  const approved = change(second.scenario, first.id, "Approved");
  assert.equal(stockLevels(approved.scenario, "SUP-02", "water").reserved, 1000);
  assert.match(execute(approved.scenario, { action: "changeOrder", id: second.id, status: "Approved" }).result.message, /Insufficient/);
  const previous = approved.scenario.requests.find(entry => entry.id === demand.id)!;
  assert.equal(execute(approved.scenario, { action: "saveRequest", id: demand.id,
    value: { ...previous, items: [{ resource: "water", quantity: 800 }] } }).result.ok, false);
  const released = change(approved.scenario, first.id, "Cancelled");
  assert.equal(stockLevels(released.scenario, "SUP-02", "water").reserved, 0);
  assert.ok(change(released.scenario, second.id, "Approved").result.ok);
});

test("dispatch consumes principal stock exactly once, and delivery counts only after approved dispatch", () => {
  const demand = request(seedScenario());
  const pending = draft(demand.scenario, demand.id);
  assert.equal(execute(pending.scenario, { action: "changeOrder", id: pending.id, status: "Dispatched" }).result.ok, false);
  const approved = change(pending.scenario, pending.id, "Approved");
  const assigned = change(approved.scenario, pending.id, "Assigned", "RS-005");
  assert.equal(execute(assigned.scenario, { action: "changeOrder", id: pending.id, status: "Delivered" }).result.ok, false);
  const before = stockLevels(assigned.scenario, "SUP-02", "water");
  const dispatched = change(assigned.scenario, pending.id, "Dispatched");
  const after = stockLevels(dispatched.scenario, "SUP-02", "water");
  assert.equal(after.total, before.total - 1000);
  assert.equal(after.available, before.available);
  assert.equal(after.reserved, 0);
  assert.equal(requestLevels(dispatched.scenario, demand.id, "water").delivered, 0);
  assert.equal(requestLevels(dispatched.scenario, demand.id, "water").reserved, 1000);
  assert.equal(execute(dispatched.scenario, { action: "changeOrder", id: pending.id, status: "Dispatched" }).result.ok, false);
  assert.equal(execute(dispatched.scenario, { action: "changeOrder", id: pending.id, status: "Cancelled" }).result.ok, false);
  const transit = change(dispatched.scenario, pending.id, "In transit");
  const delivered = change(transit.scenario, pending.id, "Delivered");
  assert.equal(stockLevels(delivered.scenario, "SUP-02", "water").total, after.total);
  assert.equal(requestLevels(delivered.scenario, demand.id, "water").delivered, 1000);
  assert.equal(requestLevels(delivered.scenario, demand.id, "water").remaining, 1200);
  assert.equal(delivered.scenario.vehicles.find(vehicle => vehicle.id === "RS-005")?.status, "Delivered");
  assert.ok(delivered.scenario.alerts.some(alert => alert.category === "Delivery completed" && alert.entityId === pending.id));
});

test("demand assessment responds to waiting time, escalation, partial allocation and stock gaps", () => {
  const seeded = seedScenario();
  const demand = request(seeded, 90_000);
  const record = demand.scenario.requests.find(entry => entry.id === demand.id)!;
  const now = Date.parse(record.created);
  const before = assessDemand(demand.scenario, record, now);
  assert.ok(before.shortage > 0);
  assert.ok(before.rows[0].planningEstimate > 0);
  assert.ok(assessDemand(demand.scenario, record, now + 86_400_000 * 3).score > before.score);
  const raised = simulate(demand.scenario, { type: "start-flood" }, operationId).scenario;
  const after = assessDemand(raised, raised.requests.find(entry => entry.id === demand.id)!, now);
  assert.ok(after.rows[0].required > before.rows[0].required);
  assert.ok(raised.incidents[0].population > seeded.incidents[0].population);
});

test("greedy allocation splits priority demand across eligible warehouses and compatible vehicles", () => {
  const demand = request(seedScenario(), 4200);
  const record = demand.scenario.requests.find(entry => entry.id === demand.id)!;
  const ranked = rankSuppliers(demand.scenario, record, "water", 4200);
  assert.ok(ranked.length > 1);
  assert.ok(ranked.every(row => row.supplierId !== "SUP-07" && row.quantity <= row.available));
  const plan = optimise(demand.scenario, operationId, demand.id);
  assert.equal(plan.allocated + plan.unfulfilled, 4200);
  assert.ok(new Set(plan.deliveries.map(delivery => delivery.supplierId)).size > 1);
  assert.equal(new Set(plan.deliveries.map(delivery => delivery.vehicle.id)).size, plan.deliveries.length);
  assert.ok(plan.deliveries.every(delivery => orderWeight(delivery) <= delivery.vehicle.capacity && delivery.vehicle.type !== "Ambulance"));
  const noStock = { ...demand.scenario, suppliers: demand.scenario.suppliers.map(supplier => ({ ...supplier, available: false })) };
  assert.equal(optimise(noStock, operationId, demand.id).unfulfilled, 4200);
});

test("fleet guards reject excessive payload, unavailable vehicles and duplicate commitments", () => {
  const demand = request(seedScenario(), 2500);
  const first = draft(demand.scenario, demand.id, 1500);
  const approved = change(first.scenario, first.id, "Approved");
  const route = bestRoute(approved.scenario, "SUP-02", "CAMP-01")!;
  const ranked = rankVehicles(approved.scenario, "SUP-02", [{ resource: "water", quantity: 1500 }], route);
  assert.ok(ranked.every(entry => entry.vehicle.capacity >= 1500 && !["Breakdown", "Unavailable"].includes(entry.vehicle.status)));
  assert.equal(execute(approved.scenario, { action: "changeOrder", id: first.id, status: "Assigned", vehicleId: "RS-005" }).result.ok, false);
  assert.equal(execute(approved.scenario, { action: "changeOrder", id: first.id, status: "Assigned", vehicleId: "RS-011" }).result.ok, false);
  const assigned = change(approved.scenario, first.id, "Assigned", "RS-006");
  const second = draft(assigned.scenario, demand.id, 600, "SUP-03");
  const approvedSecond = change(second.scenario, second.id, "Approved");
  assert.equal(execute(approvedSecond.scenario, { action: "changeOrder", id: second.id, status: "Assigned", vehicleId: "RS-006" }).result.ok, false);
  const breakdown = simulate(approvedSecond.scenario, { type: "vehicle-breakdown", vehicleId: "RS-006" }, operationId).scenario;
  assert.equal(breakdown.vehicles.find(entry => entry.id === "RS-006")?.status, "Breakdown");
  assert.equal(breakdown.orders.find(entry => entry.id === first.id)?.status, "Replanning required");
  assert.equal(stockLevels(breakdown, "SUP-02", "water").reserved, 1500);
});

test("simulated graph returns a feasible alternate path and reports disconnected endpoints", () => {
  const scenario = seedScenario();
  const [main, alternate] = candidateRoutes(scenario, "SUP-02", "CAMP-01");
  assert.ok(main && alternate);
  assert.notDeepEqual(main.segments, alternate.segments);
  const [a, b] = main.path;
  const restrictions = [...scenario.restrictions, { id: "local-segment", name: "Exercise closure", reason: "Closure", active: true,
    location: a, segmentId: segmentId(a, b) }];
  assert.equal(routeFeasible(main, restrictions), false);
  const route = candidateRoutes({ ...scenario, restrictions }, "SUP-02", "CAMP-01", 1)[0];
  assert.ok(route && routeFeasible(route, restrictions));
  assert.deepEqual(findPaths(scenario, [0, 0], [17.41, 78.56]), []);
});

test("warehouse interruption only transfers a reservation after an operator approves the revised plan", () => {
  const created = request(seedScenario());
  const pending = draft(created.scenario, created.id, 500);
  const approved = change(pending.scenario, pending.id, "Approved");
  const supplier = approved.scenario.suppliers.find(entry => entry.id === "SUP-02")!;
  const unavailable = step(approved.scenario, { action: "saveSupplier", id: supplier.id, value: { ...supplier, available: false } });
  assert.equal(unavailable.scenario.orders.find(entry => entry.id === pending.id)?.status, "Replanning required");
  const planned = step(unavailable.scenario, { action: "runSimulation", event: { type: "replan" } });
  const assignment = planned.scenario.comparison?.assignments?.find(entry => entry.orderId === pending.id);
  assert.ok(assignment?.supplierId && assignment.supplierId !== supplier.id);
  assert.equal(stockLevels(planned.scenario, supplier.id, "water").reserved, 500);
  const revised = step(planned.scenario, { action: "runSimulation", event: { type: "approve-plan" } });
  assert.equal(stockLevels(revised.scenario, supplier.id, "water").reserved, 0);
  assert.equal(revised.scenario.orders.find(entry => entry.id === pending.id)?.supplierId, assignment.supplierId);
  assert.equal(stockLevels(revised.scenario, assignment.supplierId, "water").reserved, stockLevels(planned.scenario, assignment.supplierId, "water").reserved + 500);
});

test("persistent end-to-end coordination, blocked shipment, diversion approval, and delivery", () => {
  const directory = mkdtempSync(join(tmpdir(), "reliefswarm-test-"));
  const file = join(directory, "test.sqlite");
  let repo = new ScenarioRepository(file);
  function transact(command: OperationalCommand, key = crypto.randomUUID(), revision?: number) {
    return repo.mutate({ id: key, signature: JSON.stringify(command), revision }, scenario => execute(scenario, commandSchema.parse(command)));
  }
  try {
    const firstSeed = repo.snapshot()!;
    const added = transact({ action: "saveRequest", value: { incidentId: operationId, campId: "CAMP-01",
      priority: "Critical", items: [{ resource: "water", quantity: 440 }] } });
    assert.ok(added.result.ok);
    const requestId = added.result.id!;
    assert.equal(repo.snapshot(added.revision), undefined);
    repo.close();
    repo = new ScenarioRepository(file);
    assert.equal(repo.snapshot()!.revision, added.revision);
    const stale = transact({ action: "runCoordination", incidentId: operationId, requestId }, crypto.randomUUID(), firstSeed.revision);
    assert.equal(stale.result.ok, false);
    const command: OperationalCommand = { action: "runCoordination", incidentId: operationId, requestId };
    const key = crypto.randomUUID();
    const planned = transact(command, key);
    assert.ok(planned.result.ok, planned.result.message);
    const replay = transact(command, key);
    assert.equal(replay.replayed, true);
    assert.equal(replay.revision, planned.revision);
    const order = planned.scenario.orders.find(entry => entry.requestId === requestId)!;
    assert.equal(order.status, "Pending approval");
    const approved = transact({ action: "changeOrder", id: order.id, status: "Approved" });
    assert.ok(approved.result.ok, approved.result.message);
    const assigned = transact({ action: "changeOrder", id: order.id, status: "Assigned", vehicleId: order.suggestedVehicleId });
    assert.ok(assigned.result.ok, assigned.result.message);
    const dispatched = transact({ action: "changeOrder", id: order.id, status: "Dispatched" });
    assert.ok(dispatched.result.ok, dispatched.result.message);
    const dispatchedOrder = dispatched.scenario.orders.find(entry => entry.id === order.id)!;
    const stockAfterDispatch = stockLevels(dispatched.scenario, order.supplierId, "water").total;
    const blockage = transact({ action: "runSimulation", event: { type: "road-block", restrictionId: dispatchedOrder.routeId! } });
    assert.ok(blockage.result.ok, blockage.result.message);
    assert.equal(blockage.scenario.orders.find(entry => entry.id === order.id)?.status, "Replanning required");
    const replanned = transact({ action: "runSimulation", event: { type: "replan" } });
    assert.ok(replanned.result.ok, replanned.result.message);
    assert.ok(replanned.scenario.comparison?.assignments?.some(entry => entry.orderId === order.id));
    const revised = transact({ action: "runSimulation", event: { type: "approve-plan" } });
    assert.ok(revised.result.ok, revised.result.message);
    assert.equal(revised.scenario.orders.find(entry => entry.id === order.id)?.status, "In transit");
    const progressed = transact({ action: "runSimulation", event: { type: "delivery-progress", orderId: order.id } });
    assert.ok(progressed.result.ok, progressed.result.message);
    const delivered = transact({ action: "changeOrder", id: order.id, status: "Delivered" });
    assert.ok(delivered.result.ok, delivered.result.message);
    assert.equal(stockLevels(delivered.scenario, order.supplierId, "water").total, stockAfterDispatch);
    assert.equal(requestLevels(delivered.scenario, requestId, "water").delivered, 440);
    assert.ok(delivered.scenario.events.some(entry => entry.source === "coordination" && entry.entityId === order.id));
    assert.ok(delivered.scenario.alerts.some(entry => entry.category === "Road blockage"));
    const shortage = transact({ action: "runSimulation", event: { type: "supplier-shortage", supplierId: "SUP-08" } });
    assert.ok(shortage.result.ok);
    assert.equal(stockLevels(shortage.scenario, "SUP-08", "water").reserved, stockLevels(delivered.scenario, "SUP-08", "water").reserved);
    assert.ok(stockLevels(shortage.scenario, "SUP-08", "water").available < stockLevels(delivered.scenario, "SUP-08", "water").available);
    const reset = transact({ action: "resetScenario" });
    assert.ok(reset.result.ok);
    assert.equal(reset.scenario.requests.length, 20);
    assert.equal(reset.scenario.orders.length, 10);
    assert.equal(reset.scenario.comparison, undefined);
  } finally {
    repo.close();
    for (const suffix of ["", "-shm", "-wal"]) rmSync(file + suffix, { force: true });
    rmdirSync(directory);
  }
});

test("7-stage workflow summary tracks emergency progression and blocks duplicate coordination", () => {
  const seeded = seedScenario();
  const baseWorkflow = getOperationWorkflow(seeded, operationId);
  assert.equal(baseWorkflow.stages.length, 7);
  assert.equal(baseWorkflow.currentStage.key, "approval");

  const emptyIncident = step(seeded, {
    action: "saveIncident",
    value: {
      name: "Stage 2 Test", type: "Flood", severity: "High", status: "Responding",
      location: [17.4, 78.5], regionIds: ["REG-01"], population: 500, weather: "", risk: "", infrastructure: "", recommendation: "",
    },
  });
  assert.equal(getOperationWorkflow(emptyIncident.scenario, emptyIncident.id).currentStage.key, "requirements");

  const withReq = step(emptyIncident.scenario, {
    action: "saveRequest",
    value: { incidentId: emptyIncident.id, campId: "CAMP-01", priority: "Critical", items: [{ resource: "water", quantity: 100 }] },
  });
  assert.equal(getOperationWorkflow(withReq.scenario, emptyIncident.id).currentStage.key, "planning");

  const coordinated = step(withReq.scenario, { action: "runCoordination", incidentId: emptyIncident.id, requestId: withReq.id });
  assert.equal(getOperationWorkflow(coordinated.scenario, emptyIncident.id).currentStage.key, "approval");

  const duplicate = execute(coordinated.scenario, { action: "runCoordination", incidentId: emptyIncident.id, requestId: withReq.id });
  assert.equal(duplicate.result.ok, false);
});

test("unreachable replan marks affected orders Blocked safely without mutating stock", () => {
  const created = request(seedScenario(), 300);
  const pending = draft(created.scenario, created.id, 300, "SUP-02");
  const approved = change(pending.scenario, pending.id, "Approved");
  const assigned = change(approved.scenario, pending.id, "Assigned", "RS-005");
  const dispatched = change(assigned.scenario, pending.id, "Dispatched");
  const stockBefore = stockLevels(dispatched.scenario, "SUP-02", "water").total;

  const closedCamp = {
    ...dispatched.scenario,
    camps: dispatched.scenario.camps.map(camp => camp.id === "CAMP-01" ? { ...camp, access: "Closed" as const } : camp),
    orders: dispatched.scenario.orders.map(order => order.id === pending.id ? { ...order, status: "Replanning required" as const } : order),
  };
  const failedReplan = execute(closedCamp, { action: "runSimulation", event: { type: "replan" } });
  assert.equal(failedReplan.result.ok, true);
  assert.match(failedReplan.result.message, /No feasible revised delivery/);
  assert.equal(failedReplan.scenario.orders.find(o => o.id === pending.id)?.status, "Blocked");
  assert.equal(failedReplan.scenario.comparison, undefined);
  assert.equal(stockLevels(failedReplan.scenario, "SUP-02", "water").total, stockBefore);
  assert.ok(failedReplan.scenario.alerts.some(alert => alert.title === "No feasible revised delivery"));
});

test("reportTelemetry updates vehicle coordinates, advances Dispatched to In transit, and detects road closures", () => {
  const created = request(seedScenario(), 300);
  const pending = draft(created.scenario, created.id, 300, "SUP-02");
  const approved = change(pending.scenario, pending.id, "Approved");
  const assigned = change(approved.scenario, pending.id, "Assigned", "RS-005");
  const dispatched = change(assigned.scenario, pending.id, "Dispatched");

  const openPing = step(dispatched.scenario, {
    action: "reportTelemetry",
    vehicleId: "RS-005",
    location: [17.425, 78.545],
    area: "Tarnaka corridor",
  });
  assert.equal(openPing.scenario.orders.find(o => o.id === pending.id)?.status, "In transit");
  assert.equal(openPing.scenario.vehicles.find(v => v.id === "RS-005")?.area, "Tarnaka corridor");

  const restriction = openPing.scenario.restrictions.find(r => r.active)!;
  const blockedCommand: OperationalCommand = {
    action: "reportTelemetry",
    vehicleId: "RS-005",
    location: restriction.location,
  };
  const closurePing = step(openPing.scenario, blockedCommand);
  assert.equal(closurePing.scenario.orders.find(o => o.id === pending.id)?.status, "Replanning required");
  assert.ok(closurePing.scenario.alerts.some(a => a.category === "Road blockage" && a.entityId === pending.id));
  const trigger = triggerFor(blockedCommand, closurePing.scenario);
  assert.deepEqual(trigger?.stages, ["route", "logistics"]);
});
