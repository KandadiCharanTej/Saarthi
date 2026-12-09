import { createHash, randomUUID } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { operationId } from "@/data/scenario";
import { commandSchema, mutationResponse, receiptSchema, snapshotSchema } from "@/lib/api-contract";
import { metrics, orderContext, resourceTotals, stockLevels } from "@/lib/operations";
import { assessDemand, optimise, planningAssumptions, priorityWeights, rankSuppliers, rankVehicles } from "@/lib/planning";
import { bestRoute } from "@/lib/routing";
import { limitAnalysis, limitMutation, publicDemo, readJson, RequestError, requestSession, requireSameOrigin, takeAiBudget, validEntityId } from "@/server/http";
import { execute } from "@/server/services/execute";
import { assignedWeight } from "@/server/services/orders";
import { cancelSwarm, executeSwarm, manualTrigger, queueSwarm, triggerFor } from "@/server/services/swarm";
import { externalRouting } from "@/server/services/external-routing";
import { resourceIds, type Scenario } from "@/types/operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ resource?: string[] }> };
const headers = { "Cache-Control": "no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const error = (status: number, message: string, issues?: unknown) => json({ error: { message, issues } }, status);
const failure = () => error(500, "The operational database could not complete the request.");
const named = {
  incidents: "incidents", regions: "regions", camps: "camps", requests: "requests", suppliers: "suppliers",
  vehicles: "vehicles", routes: "routes", restrictions: "restrictions", orders: "orders",
  events: "events", alerts: "alerts", executions: "executions", workflows: "workflows",
} as const;
const find = <T extends { id: string }>(array: T[], id?: string) => array.find(row => row.id === id);

function collection(scenario: Scenario, name: keyof typeof named) {
  if (name === "vehicles") return scenario.vehicles.map(vehicle => ({
    ...vehicle, assignedLoadKg: assignedWeight(scenario, vehicle.id),
    assignedOrder: scenario.orders.find(order => order.vehicleId === vehicle.id && !["Delivered", "Cancelled"].includes(order.status))?.id,
    available: ["Available", "Delivered"].includes(vehicle.status),
  }));
  if (name === "orders") return scenario.orders.map(order => {
    const { incident, camp } = orderContext(scenario, order);
    return { ...order, incidentId: incident?.id, campId: camp?.id, approved: order.history.some(event => event.title === "Approved"),
      estimatedArrival: order.stockIssued ? new Date(Date.parse(order.history.find(event => event.title === "Dispatched")?.time ?? order.created ?? order.history[0].time)
        + order.etaMinutes * 60_000).toISOString() : undefined };
  });
  return scenario[named[name]] ?? [];
}

export async function GET(request: Request, context: Context) {
  try {
    const [entity, id, third] = (await context.params).resource ?? [];
    if (third) return error(404, "Collection does not exist.");
    if (id && !validEntityId(id)) return error(400, "Invalid record identifier.");
    const { repository, id: sessionId, scope } = await requestSession();
    const tag = request.headers.get("If-None-Match")?.match(/^"scenario-(\d+)(?:-([a-f0-9]{16}))?"$/);
    const snapshot = repository.snapshot(!entity && tag && tag[2] === scope ? Number(tag[1]) : undefined);
    if (!snapshot) return new Response(null, { status: 304, headers });
    const { scenario, revision } = snapshot;
    if (!entity) return Response.json(snapshotSchema.parse({ ...snapshot, scope }), { headers: { ...headers, ETag: `"scenario-${revision}${scope ? `-${scope}` : ""}"` } });
    const search = new URL(request.url).searchParams;
    const incidentId = search.get("incidentId") ?? operationId;
    if (!validEntityId(incidentId)) return error(400, "Invalid emergency identifier.");
    if (["allocation", "demand-assessment", "recommendations", "fleet-recommendations"].includes(entity)) limitAnalysis(sessionId);
    if (entity === "dashboard") return json({ data: { ...metrics(scenario, incidentId), resources: resourceTotals(scenario),
      criticalAlerts: scenario.alerts.filter(alert => alert.severity === "Critical" && !alert.read).length }, revision });
    if (entity === "planning-config") return json({ data: scenario.planning ?? { rates: planningAssumptions, weights: priorityWeights }, revision });
    if (entity === "inventory") {
      if (id && !find(scenario.suppliers, id)) return error(404, "Supplier does not exist.");
      const data = scenario.suppliers.filter(supplier => !id || id === supplier.id).flatMap(supplier => supplier.inventory.map(item => ({
        ...item, supplierId: supplier.id, ...stockLevels(scenario, supplier.id, item.resource),
      })));
      return json({ data, revision });
    }
    if (entity === "demand-assessment") {
      const record = find(scenario.requests, id);
      if (id && !record) return error(404, "Relief request does not exist.");
      return json({ data: record ? assessDemand(scenario, record) : scenario.requests.map(row => assessDemand(scenario, row)), revision });
    }
    if (entity === "recommendations") {
      const record = find(scenario.requests, id);
      const resource = z.enum(resourceIds).safeParse(search.get("resource"));
      if (!record) return error(404, "Relief request does not exist.");
      if (!resource.success) return error(400, "Provide a valid resource category.");
      const levels = assessDemand(scenario, record).rows.find(row => row.resource === resource.data);
      if (!levels) return error(400, "This resource is absent from the request.");
      let shortage = Math.max(0, levels.remaining - levels.reserved);
      const ranked = rankSuppliers(scenario, record, resource.data, shortage).map(row => {
        const quantity = Math.min(row.available, shortage);
        shortage -= quantity;
        return { ...row, quantity };
      });
      return json({ data: { ranked, shortage }, revision });
    }
    if (entity === "fleet-recommendations") {
      const order = find(scenario.orders, id);
      if (!order) return error(404, "Relief order does not exist.");
      const camp = orderContext(scenario, order).camp;
      const route = camp ? bestRoute(scenario, order.supplierId, camp.id) : undefined;
      return json({ data: { route, ranked: route ? rankVehicles(scenario, order.supplierId, order.items, route) : [] }, revision });
    }
    if (entity === "allocation") {
      if (!find(scenario.incidents, incidentId)) return error(404, "Incident does not exist.");
      const requestId = search.get("requestId");
      if (requestId && !scenario.requests.some(row => row.id === requestId && row.incidentId === incidentId)) return error(404, "Relief request does not exist for this incident.");
      return json({ data: optimise(scenario, incidentId, requestId ?? undefined), revision });
    }
    if (!Object.hasOwn(named, entity)) return error(404, "Collection does not exist.");
    const records = collection(scenario, entity as keyof typeof named);
    const data = id ? records.find(record => record.id === id) : records;
    return data ? json({ data, revision }) : error(404, "Record does not exist.");
  } catch (issue) {
    if (issue instanceof RequestError) return error(issue.status, issue.message);
    console.error("ReliefSwarm operational read failed.");
    return failure();
  }
}

const recordActions = {
  incidents: "saveIncident", regions: "saveRegion", camps: "saveCamp", requests: "saveRequest", suppliers: "saveSupplier",
  inventory: "saveInventory", vehicles: "saveVehicle", orders: "createOrder", restrictions: "saveRestriction",
} as const;
const deletable = { regions: "region", camps: "camp", requests: "request", suppliers: "supplier", vehicles: "vehicle" } as const;

async function mutate(request: Request, context: Context) {
  try {
    const [entity, id, action, extra] = (await context.params).resource ?? [];
    if (extra) return error(404, "Operation does not exist.");
    requireSameOrigin(request);
    if (id && !validEntityId(id)) return error(400, "Invalid record identifier.");
    const method = request.method;
    const body = method === "DELETE" ? {} : await readJson(request);
    if (body === undefined || !body || typeof body !== "object" || Array.isArray(body)) return error(400, "Supply a JSON object.");
    let input: unknown = body;
    if (entity) {
      if (method === "DELETE" && id && Object.hasOwn(deletable, entity)) input = { action: "remove", id, entity: deletable[entity as keyof typeof deletable] };
      else if (method === "DELETE" && entity === "orders" && id) input = { action: "changeOrder", id, status: "Cancelled" };
      else if (entity === "orders" && id && action === "transition") input = { ...body, action: "changeOrder", id };
      else if (entity === "inventory" && id && action === "adjust" && method === "POST") input = { ...body, action: "adjustInventory", id };
      else if (entity === "planning-config" && method === "PATCH") input = { action: "savePlanning", value: body };
      else if (entity === "alerts") input = { action: "markRead", id };
      else if (entity === "routes" && method === "POST") input = { ...body, action: "planRoutes" };
      else if (entity === "workflows" && method === "POST") input = { ...body, action: "runCoordination" };
      else if (entity === "simulation" && method === "POST") input = { ...body, action: "runSimulation" };
      else if (entity === "telemetry" && method === "POST") input = { ...body, action: "reportTelemetry" };
      else if (Object.hasOwn(recordActions, entity) && !action && (method === "POST" || (method === "PATCH" && id))) {
        input = { action: recordActions[entity as keyof typeof recordActions], id, value: body };
      } else return error(405, "This method is unavailable for the selected operation.");
    }
    const command = commandSchema.safeParse(input);
    if (!command.success) return error(400, "Invalid operational command.", command.error.issues.map(issue => ({ path: issue.path, message: issue.message })));
    const ifMatch = request.headers.get("If-Match");
    const receipt = receiptSchema.safeParse({ id: request.headers.get("Idempotency-Key") ?? randomUUID(),
      revision: ifMatch === null ? undefined : Number(ifMatch.match(/^"scenario-(\d+)"$/)?.[1]) });
    if (!receipt.success) return error(400, "Invalid mutation key or scenario revision.");
    if (publicDemo() && ["savePlanning", "pauseSwarm", "tickSwarm", "resetSwarm"].includes(command.data.action))
      return error(403, "This operation is unavailable in the public exercise.");
    const { repository, id: sessionId, scope } = await requestSession({ create: false });
    limitMutation(sessionId);
    const external = command.data.action === "planRoutes" ? (await externalRouting.plan(repository.snapshot()!.scenario,
      command.data.supplierId, command.data.campId)).routes : undefined;
    const result = repository.mutate({ ...receipt.data,
      signature: createHash("sha256").update(JSON.stringify(command.data)).digest("hex") }, scenario => {
      if (command.data.action === "cancelSwarm") return cancelSwarm(scenario, command.data.id);
      if (command.data.action === "runSwarm") {
        const queued = queueSwarm(scenario, manualTrigger(command.data.incidentId));
        return { ...queued, payload: { swarmId: queued.result.ok ? queued.result.id : undefined } };
      }
      const applied = execute(scenario, command.data, external);
      if (!applied.result.ok || applied.scenario === scenario) return applied;
      const trigger = triggerFor(command.data, applied.scenario, applied.result.id, scenario);
      if (!trigger) return applied;
      const queued = queueSwarm(applied.scenario, trigger);
      return queued.result.ok ? { ...applied, scenario: queued.scenario, payload: { swarmId: queued.result.id } } : applied;
    });
    const swarmId = (result.payload as { swarmId?: string } | undefined)?.swarmId;
    if (result.result.ok && swarmId && !result.replayed) {
      const providerAllowed = takeAiBudget(sessionId);
      after(() => executeSwarm(repository, swarmId, undefined, providerAllowed));
    }
    const code = !result.result.ok ? result.result.message.includes("does not exist") ? 404 : 409
      : method === "POST" && entity && !id && !result.replayed ? 201 : 200;
    return json(mutationResponse.parse({ ...result, scope }), code);
  } catch (issue) {
    if (issue instanceof RequestError) return error(issue.status, issue.message);
    console.error("ReliefSwarm operational mutation failed.");
    return failure();
  }
}

export const POST = mutate;
export const PATCH = mutate;
export const DELETE = mutate;
