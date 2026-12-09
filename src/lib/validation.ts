import { z } from "zod";
import { incidentStatuses, incidentTypes, priorities, resourceIds, vehicleStatuses, vehicleTypes } from "@/types/operations";

const label = z.string().trim().min(2, "Enter at least 2 characters.").max(100);
const detail = z.string().trim().max(250);
const reference = z.string().min(1, "Choose an option.");
export const accessSchema = z.enum(["Open", "Restricted", "Closed"]);
const integer = (min: number, max: number) => z.coerce.number().int().min(min).max(max);
export const coordinates = z.tuple([z.coerce.number().min(-85).max(85), z.coerce.number().min(-180).max(180)]);
export const items = z.array(z.object({ resource: z.enum(resourceIds), quantity: integer(1, 1_000_000) }))
  .min(1, "Add at least one resource.")
  .refine(rows => new Set(rows.map(row => row.resource)).size === rows.length, "Each resource can appear only once.");
export const incidentSchema = z.object({
  name: label, type: z.enum(incidentTypes), severity: z.enum(priorities), status: z.enum(incidentStatuses),
  location: coordinates, regionIds: z.array(reference), population: integer(0, 100_000_000), weather: detail,
  risk: detail, infrastructure: detail, recommendation: detail, description: detail.optional(),
});
export const requestSchema = z.object({ incidentId: reference, campId: reference, priority: z.enum(priorities), items, deadline: z.iso.datetime({ offset: true }).optional() });
export const supplierSchema = z.object({ name: label, area: label, location: coordinates, reliability: integer(0, 100), contact: detail, available: z.boolean(), access: accessSchema.optional() });
export const vehicleSchema = z.object({ id: label.regex(/^[A-Za-z0-9-]+$/, "Use letters, numbers and hyphens."), type: z.enum(vehicleTypes), status: z.enum(vehicleStatuses), capacity: integer(1, 100_000), driver: detail, area: label, location: coordinates });
export const orderSchema = z.object({ requestId: reference, supplierId: reference, priority: z.enum(priorities), etaMinutes: integer(1, 1440), items });
export const inventorySchema = z.object({ resource: z.enum(resourceIds), total: integer(0, 1_000_000), lowStock: integer(0, 1_000_000).optional() });
export const campSchema = z.object({
  name: label, regionId: reference, incidentId: reference, location: coordinates,
  capacity: integer(1, 100_000), occupancy: integer(0, 100_000), access: accessSchema, priority: z.enum(priorities),
}).refine(value => value.occupancy <= value.capacity, { message: "Occupancy must be within camp capacity.", path: ["occupancy"] });
export const regionSchema = z.object({
  name: label, location: coordinates, population: integer(0, 100_000_000),
  radius: integer(1, 100_000), severity: z.enum(priorities), infrastructure: detail, access: accessSchema,
});
