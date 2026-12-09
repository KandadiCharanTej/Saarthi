import { z } from "zod";
import { campSchema, coordinates, incidentSchema, inventorySchema, orderSchema, regionSchema, requestSchema, supplierSchema, vehicleSchema } from "@/lib/validation";
import { orderStatuses, priorities, resourceIds } from "@/types/operations";
import type { Scenario } from "@/types/operations";

const id = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/);
export const simulationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("start-flood") }),
  z.object({ type: z.literal("demand-surge"), requestId: id }),
  z.object({ type: z.literal("road-block"), restrictionId: id }),
  z.object({ type: z.literal("vehicle-breakdown"), vehicleId: id }),
  z.object({ type: z.literal("supplier-shortage"), supplierId: id }),
  z.object({ type: z.literal("supplier-unavailable"), supplierId: id }),
  z.object({ type: z.literal("delivery-delay"), orderId: id, minutes: z.number().int().min(1).max(240) }),
  z.object({ type: z.literal("critical-request"), campId: id, incidentId: id }),
  z.object({ type: z.literal("delivery-progress"), orderId: id }),
  z.object({ type: z.literal("replan") }),
  z.object({ type: z.literal("approve-plan") }),
  z.object({ type: z.literal("reject-plan") }),
]);
const optionalId = id.optional();
export const planningConfigSchema = z.object({
  rates: z.record(z.enum(resourceIds), z.number().min(0).max(100)),
  weights: z.object({ severity: z.number(), urgency: z.number(), shortage: z.number(), population: z.number(), waiting: z.number(), deadline: z.number(), stock: z.number() })
    .refine(weights => Object.values(weights).every(weight => weight >= 0 && weight <= 100) &&
      Object.values(weights).some(weight => weight > 0), "Use nonnegative weights up to 100 and at least one positive weight."),
});
export const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("saveIncident"), id: optionalId, value: incidentSchema }),
  z.object({ action: z.literal("saveRegion"), id: optionalId, value: regionSchema }),
  z.object({ action: z.literal("saveCamp"), id: optionalId, value: campSchema }),
  z.object({ action: z.literal("saveRequest"), id: optionalId, value: requestSchema }),
  z.object({ action: z.literal("saveSupplier"), id: optionalId, value: supplierSchema }),
  z.object({ action: z.literal("saveInventory"), id, value: inventorySchema }),
  z.object({ action: z.literal("adjustInventory"), id, resource: z.enum(resourceIds), delta: z.number().int().min(-1_000_000).max(1_000_000).refine(value => value !== 0) }),
  z.object({ action: z.literal("savePlanning"), value: planningConfigSchema }),
  z.object({ action: z.literal("saveVehicle"), id: optionalId, value: vehicleSchema }),
  z.object({ action: z.literal("createOrder"), id: optionalId, value: orderSchema }),
  z.object({ action: z.literal("changeOrder"), id, status: z.enum(orderStatuses), vehicleId: optionalId, routeId: optionalId, acknowledgeReview: z.boolean().optional() }),
  z.object({ action: z.literal("markRead"), id: optionalId }),
  z.object({ action: z.literal("runSimulation"), event: simulationSchema, incidentId: optionalId }),
  z.object({ action: z.enum(["runSwarm", "pauseSwarm", "tickSwarm", "resetSwarm", "resolveConflict", "resetScenario"]), incidentId: optionalId }),
  z.object({ action: z.literal("cancelSwarm"), id }),
  z.object({ action: z.literal("tracking"), control: z.enum(["start", "pause", "reset", "speed"]), speed: z.number().int().min(1).max(120).optional() }),
  z.object({ action: z.literal("planRoutes"), supplierId: id, campId: id }),
  z.object({ action: z.literal("saveRestriction"), id: optionalId, value: z.object({
    name: z.string().trim().min(2).max(100), location: coordinates, reason: z.string().trim().min(2).max(250),
    active: z.boolean(), segmentId: z.string().max(100).optional(), severity: z.enum(priorities).default("High"),
  }) }),
  z.object({ action: z.literal("runCoordination"), incidentId: id, requestId: optionalId }),
  z.object({
    action: z.literal("reportTelemetry"),
    vehicleId: id,
    location: coordinates,
    area: z.string().trim().min(2).max(100).optional(),
    speedKmh: z.number().min(0).max(180).optional(),
    note: z.string().trim().max(200).optional(),
  }),
  z.object({ action: z.literal("remove"), id, entity: z.enum(["region", "camp", "request", "supplier", "vehicle"]) }),
]);

export type OperationalCommand = z.output<typeof commandSchema>;
export const receiptSchema = z.object({ id: z.uuid(), revision: z.number().int().positive().optional() });
export const resultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), message: z.string(), id: z.string().optional() }),
  z.object({ ok: z.literal(false), message: z.string() }),
]);
const entityList = z.array(z.looseObject({ id }));
const scenarioShape = z.looseObject({
  incidents: entityList, regions: entityList, camps: entityList, requests: entityList, suppliers: entityList, vehicles: entityList,
  routes: entityList, restrictions: entityList, orders: entityList, events: entityList, alerts: entityList, executions: entityList,
  swarmStatus: z.enum(["Ready", "Running", "Paused", "Complete"]), swarmCursor: z.number(), conflictResolved: z.boolean(),
});
export const snapshotSchema = z.object({
  revision: z.number().int().positive(),
  scope: z.string().optional(),
  scenario: scenarioShape.transform(value => value as unknown as Scenario),
});
export const mutationResponse = snapshotSchema.extend({ result: resultSchema, payload: z.unknown().optional(), replayed: z.boolean().optional() });
