import { hospitals } from "@/data/scenario";
import type { Coordinates, DeliveryRoute, Scenario } from "@/types/operations";

export const layers = [
  { id: "incidents", label: "Emergency zones", color: "#f87171" },
  { id: "camps", label: "Relief camps", color: "#38bdf8" },
  { id: "suppliers", label: "Warehouses", color: "#2dd4bf" },
  { id: "hospitals", label: "Hospitals", color: "#a78bfa" },
  { id: "vehicles", label: "Vehicles", color: "#60a5fa" },
  { id: "routes", label: "Routes", color: "#5eead4" },
  { id: "closures", label: "Road closures", color: "#f59e0b" },
  { id: "risk", label: "Risk zones", color: "#fb923c" },
  { id: "coverage", label: "Camp coverage", color: "#38bdf8" },
] as const;
export type LayerId = typeof layers[number]["id"];
export interface MapEntity {
  id: string; name: string; type: LayerId; location: Coordinates; note: string; status: string;
  path?: Coordinates[]; radius?: number; source?: string; updated?: string;
}

export const routeColors: Record<DeliveryRoute["status"], string> = {
  Original: "#38bdf8", Alternative: "#c4a0fa", Blocked: "#f59e0b", Proposed: "#2dd4bf",
};

export function mapEntities(scenario: Scenario): MapEntity[] {
  return [
    ...scenario.incidents.map(entry => ({ id: entry.id, name: entry.name, type: "incidents" as const, location: entry.location, note: entry.risk, status: entry.severity })),
    ...scenario.regions.map(entry => ({ id: entry.id, name: entry.name, type: "risk" as const, location: entry.location, note: `${entry.population.toLocaleString("en-IN")} people in affected area`, status: entry.severity, radius: entry.radius })),
    ...scenario.camps.map(entry => ({ id: entry.id, name: entry.name, type: "camps" as const, location: entry.location, note: `Capacity for ${entry.capacity.toLocaleString("en-IN")} people`, status: "Active" })),
    ...scenario.camps.map(entry => ({ id: `${entry.id}-coverage`, name: `${entry.name} service area`, type: "coverage" as const, location: entry.location, note: "Illustrative 1.2 km coverage radius", status: "Simulated", radius: 1200 })),
    ...scenario.suppliers.map(entry => ({ id: entry.id, name: entry.name, type: "suppliers" as const, location: entry.location, note: entry.area, status: entry.available ? "Available" : "Unavailable" })),
    ...hospitals.map(entry => ({ ...entry, type: "hospitals" as const, note: "Scenario reference location", status: "Simulated" })),
    ...scenario.vehicles.map(entry => ({ id: entry.id, name: `${entry.id} · ${entry.type}`, type: "vehicles" as const, location: entry.location, note: entry.area, status: entry.status })),
    ...scenario.restrictions.filter(entry => entry.active).map(entry => ({ id: entry.id, name: entry.name, type: "closures" as const, location: entry.location, note: entry.reason, status: "Blocked" })),
    ...scenario.routes.map(entry => ({ id: entry.id, name: entry.name, type: "routes" as const, location: entry.path[Math.floor(entry.path.length / 2)], note: entry.restriction, status: entry.status, path: entry.path,
      source: entry.source === "external" ? "OSRM · OpenStreetMap" : "Simulated network", updated: entry.updated })),
  ];
}
