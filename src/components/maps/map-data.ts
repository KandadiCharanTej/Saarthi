import { hospitals } from "@/data/scenario";
import type { Coordinates, DeliveryRoute, Scenario } from "@/types/operations";

export const layers = [
  { id: "risk", label: "Affected areas", color: "#EA580C" },
  { id: "camps", label: "Relief camps", color: "#2563EB" },
  { id: "suppliers", label: "Suppliers", color: "#15803D" },
  { id: "vehicles", label: "Vehicles", color: "#0369A1" },
  { id: "routes", label: "Delivery routes", color: "#0284C7" },
  { id: "closures", label: "Road restrictions", color: "#DC2626" },
  { id: "incidents", label: "Emergency centres", color: "#B45309" },
  { id: "hospitals", label: "Hospitals", color: "#6D28D9" },
  { id: "coverage", label: "Camp service area", color: "#2563EB" },
] as const;

export type LayerId = typeof layers[number]["id"];
export interface MapEntity {
  id: string; name: string; type: LayerId; location: Coordinates; note: string; status: string;
  path?: Coordinates[]; radius?: number; source?: string; updated?: string;
}

export const routeColors: Record<DeliveryRoute["status"], string> = {
  Original: "#2563EB",
  Alternative: "#6D28D9",
  Blocked: "#DC2626",
  Proposed: "#15803D",
};

export function mapEntities(scenario: Scenario): MapEntity[] {
  return [
    ...scenario.incidents.map(entry => ({ id: entry.id, name: entry.name, type: "incidents" as const, location: entry.location, note: entry.risk || "Emergency incident centre", status: entry.severity })),
    ...scenario.regions.map(entry => ({ id: entry.id, name: entry.name, type: "risk" as const, location: entry.location, note: `${entry.population.toLocaleString("en-IN")} people in affected area`, status: entry.severity, radius: entry.radius })),
    ...scenario.camps.map(entry => ({ id: entry.id, name: entry.name, type: "camps" as const, location: entry.location, note: `Capacity for ${entry.capacity.toLocaleString("en-IN")} people`, status: entry.access ?? "Open" })),
    ...scenario.camps.map(entry => ({ id: `${entry.id}-coverage`, name: `${entry.name} service area`, type: "coverage" as const, location: entry.location, note: "Illustrative 1.2 km coverage radius", status: "Simulated", radius: 1200 })),
    ...scenario.suppliers.map(entry => ({ id: entry.id, name: entry.name, type: "suppliers" as const, location: entry.location, note: entry.area, status: entry.available ? "Available" : "Unavailable" })),
    ...hospitals.map(entry => ({ ...entry, type: "hospitals" as const, note: "Reference hospital location", status: "Simulated" })),
    ...scenario.vehicles.map(entry => ({ id: entry.id, name: `${entry.id} · ${entry.type}`, type: "vehicles" as const, location: entry.location, note: `${entry.area} · ${entry.capacity.toLocaleString("en-IN")} kg`, status: entry.status })),
    ...scenario.restrictions.filter(entry => entry.active).map(entry => ({ id: entry.id, name: entry.name, type: "closures" as const, location: entry.location, note: entry.reason, status: "Blocked" })),
    ...scenario.routes.map(entry => ({
      id: entry.id, name: entry.name, type: "routes" as const, location: entry.path[Math.floor(entry.path.length / 2)],
      note: entry.restriction, status: entry.status, path: entry.path,
      source: entry.source === "external" ? "OSRM · OpenStreetMap" : "Simulated network", updated: entry.updated,
    })),
  ];
}
