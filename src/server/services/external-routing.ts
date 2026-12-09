import { createHash } from "node:crypto";
import { z } from "zod";
import { distanceKm } from "@/lib/operations";
import { candidateRoutes, routeFeasible } from "@/lib/routing";
import type { Coordinates, DeliveryRoute, Scenario } from "@/types/operations";

const schema = z.object({ code: z.literal("Ok"), routes: z.array(z.object({
  distance: z.number().positive(), duration: z.number().positive(),
  geometry: z.object({ type: z.literal("LineString"), coordinates: z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-85).max(85)])).min(2).max(15000) }),
})).max(8) });
type RawRoutes = z.infer<typeof schema>["routes"];
export function routingService(read: typeof fetch = fetch, endpoint = process.env.OSRM_BASE_URL || "https://routing.openstreetmap.de/routed-car") {
  const cache = new Map<string, { routes: RawRoutes; time: number }>();
  let lastRequest = 0;
  let health: { status: string; lastSuccess?: string } = { status: "Available on demand" };
  async function plan(scenario: Scenario, supplierId: string, campId: string, originOverride?: Coordinates) {
    const supplier = scenario.suppliers.find(row => row.id === supplierId);
    const camp = scenario.camps.find(row => row.id === campId);
    if (!supplier || !camp || camp.access === "Closed" || (!originOverride && supplier.access === "Closed")) return { routes: [], source: "Unavailable" };
    const origin = originOverride ?? supplier.location;
    const pair = [origin, camp.location].map(([lat, lng]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(";");
    let response = cache.get(pair);
    if ((!response || Date.now() - response.time > 600_000) && Date.now() - lastRequest >= 1100) {
      lastRequest = Date.now();
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const result = await read(`${endpoint.replace(/\/$/, "")}/route/v1/driving/${pair}?overview=full&geometries=geojson&alternatives=true&steps=false`, {
            cache: "no-store", signal: AbortSignal.timeout(4500), headers: { "User-Agent": "ReliefSwarmAI/0.1 (local emergency logistics demonstration)" },
          });
          if (result.status === 503 && attempt === 0) { await new Promise(resolve => setTimeout(resolve, 1100)); lastRequest = Date.now(); continue; }
          if (!result.ok) throw new Error("Routing provider failed.");
          response = { routes: schema.parse(await result.json()).routes, time: Date.now() };
          if (cache.size >= 96) cache.delete(cache.keys().next().value!);
          cache.set(pair, response);
          health = { status: "Connected", lastSuccess: new Date(response.time).toISOString() };
          break;
        }
      } catch { health = { ...health, status: "Fallback active" }; }
    }
    const routes: DeliveryRoute[] = (response?.routes ?? []).map((raw, index) => {
      const path = raw.geometry.coordinates.map(([lng, lat]): Coordinates => [lat, lng]);
      return { id: `OSRM-${createHash("sha256").update(JSON.stringify([supplierId, campId, originOverride, path])).digest("hex").slice(0, 14)}`,
        name: `${camp.name} · OSRM ${index ? "alternative" : "road route"}`, supplierId, campId, path, status: index ? "Alternative" as const : "Proposed" as const,
        minutes: Math.max(1, Math.ceil(raw.duration / 60)), kilometers: raw.distance / 1000, risk: "Medium" as const,
        restriction: "Checked locally against simulated closures · road estimates", source: "external" as const, updated: new Date(response!.time).toISOString() };
    }).filter(route => distanceKm(origin, route.path[0]) <= 1 && distanceKm(camp.location, route.path.at(-1)!) <= 1 && routeFeasible(route, scenario.restrictions));
    if (routes.length) return { routes, source: "OSRM · OpenStreetMap" };
    const fallback = candidateRoutes(scenario, supplierId, campId, 2, originOverride);
    return { routes: fallback, source: fallback.length ? "Simulated network fallback" : "Unavailable" };
  }
  return { plan, health: () => health };
}
const routingGlobal = globalThis as typeof globalThis & { safeReachRouting?: ReturnType<typeof routingService> };
export const externalRouting = routingGlobal.safeReachRouting ??= routingService();
