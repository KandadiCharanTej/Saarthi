import { BASE_DISPATCH_OVERHEAD_MIN, BLOCKAGE_PROXIMITY_KM, SIMULATED_ROAD_SPEED_KMH } from "@/lib/config";
import { distanceKm, routeDistance } from "@/lib/operations";
import type { Coordinates, DeliveryRoute, RoadRestriction, Scenario } from "@/types/operations";

type Edge = { to: string; id: string; distance: number };
type Path = { path: Coordinates[]; segments: string[]; kilometers: number; minutes: number };
const latitudes = [17.345, 17.366, 17.389, 17.412, 17.436, 17.465];
const longitudes = [78.425, 78.453, 78.482, 78.514, 78.546, 78.575];
const network = latitudes.flatMap(lat => longitudes.map((lon): Coordinates => [lat, lon]));
const key = (point: Coordinates) => point.map(number => number.toFixed(5)).join(",");
export const segmentId = (a: Coordinates, b: Coordinates) => [key(a), key(b)].sort().join("|");
export const routeSegments = (path: Coordinates[]) => path.slice(1).map((point, index) => segmentId(path[index], point));

function pointSegmentKm(point: Coordinates, a: Coordinates, b: Coordinates) {
  const longitudeScale = Math.cos(point[0] * Math.PI / 180);
  const dx = (b[1] - a[1]) * longitudeScale;
  const dy = b[0] - a[0];
  const length = dx * dx + dy * dy;
  const projection = length ? ((point[1] - a[1]) * longitudeScale * dx + (point[0] - a[0]) * dy) / length : 0;
  const fraction = Math.max(0, Math.min(1, projection));
  return distanceKm(point, [a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction]);
}

export function segmentBlocked(a: Coordinates, b: Coordinates, restrictions: RoadRestriction[]) {
  return restrictions.some(restriction => restriction.active && (
    restriction.segmentId ? restriction.segmentId === segmentId(a, b) : pointSegmentKm(restriction.location, a, b) < BLOCKAGE_PROXIMITY_KM
  ));
}

export function routeFeasible(route: DeliveryRoute, restrictions: RoadRestriction[]) {
  const closures = route.source === "external" ? restrictions.map(row => ({ ...row, segmentId: undefined })) : restrictions;
  return route.status !== "Blocked" && route.path.length >= 2 &&
    route.path.slice(1).every((point, index) => !segmentBlocked(route.path[index], point, closures));
}

export function findPaths(scenario: Scenario, origin: Coordinates, destination: Coordinates, limit = 2): Path[] {
  const points = new Map<string, Coordinates>();
  const graph = new Map<string, Edge[]>();
  function connect(a: Coordinates, b: Coordinates) {
    const from = key(a);
    const to = key(b);
    points.set(from, a);
    points.set(to, b);
    if (!graph.has(from)) graph.set(from, []);
    if (!graph.has(to)) graph.set(to, []);
    if (from === to || segmentBlocked(a, b, scenario.restrictions)) return;
    const distance = distanceKm(a, b);
    const id = segmentId(a, b);
    if (!graph.get(from)!.some(edge => edge.id === id)) {
      graph.get(from)!.push({ to, id, distance });
      graph.get(to)!.push({ to: from, id, distance });
    }
  }
  for (const [i, lat] of latitudes.entries()) {
    for (const [j, lon] of longitudes.entries()) {
      if (j + 1 < longitudes.length) connect([lat, lon], [lat, longitudes[j + 1]]);
      if (i + 1 < latitudes.length) connect([lat, lon], [latitudes[i + 1], lon]);
    }
  }
  const seedRoads = scenario.routes.filter(route => route.source === "seeded" || !route.source);
  const tiePoints = seedRoads.flatMap(route => route.path);
  for (const route of seedRoads) {
    for (const [index, point] of route.path.slice(1).entries()) connect(route.path[index], point);
  }
  function joinNetwork(point: Coordinates, candidates: Coordinates[]) {
    const nearest = candidates.filter(other => key(point) !== key(other))
      .map(other => ({ other, distance: distanceKm(point, other) })).filter(entry => entry.distance <= 4.5)
      .sort((a, b) => a.distance - b.distance || key(a.other).localeCompare(key(b.other))).slice(0, 3);
    nearest.forEach(({ other }) => connect(point, other));
  }
  for (const point of tiePoints) joinNetwork(point, network);
  joinNetwork(origin, [...network, ...tiePoints]);
  joinNetwork(destination, [...network, ...tiePoints]);
  const start = key(origin);
  const end = key(destination);
  if (start === end || !graph.has(start) || !graph.has(end)) return [];

  function shortest(excluded?: string): Path | undefined {
    const open = new Set(graph.keys());
    const distances = new Map<string, number>([[start, 0]]);
    const previous = new Map<string, { from: string; segment: string }>();
    while (open.size) {
      let next = "";
      let best = Infinity;
      for (const node of open) {
        const distance = distances.get(node) ?? Infinity;
        if (distance < best) { best = distance; next = node; }
      }
      if (!next || next === end) break;
      open.delete(next);
      for (const edge of graph.get(next) ?? []) {
        const total = best + edge.distance;
        if (edge.id !== excluded && open.has(edge.to) && total < (distances.get(edge.to) ?? Infinity)) {
          distances.set(edge.to, total);
          previous.set(edge.to, { from: next, segment: edge.id });
        }
      }
    }
    if (!previous.has(end)) return;
    const path = [destination];
    const segments = [];
    for (let cursor = end; cursor !== start;) {
      const step = previous.get(cursor)!;
      path.unshift(points.get(step.from)!);
      segments.unshift(step.segment);
      cursor = step.from;
    }
    const kilometers = routeDistance(path);
    return { path, segments, kilometers, minutes: Math.max(1, Math.ceil(kilometers / SIMULATED_ROAD_SPEED_KMH * 60) + BASE_DISPATCH_OVERHEAD_MIN) };
  }
  const primary = shortest();
  if (!primary || limit === 1) return primary ? [primary] : [];
  const alternative = primary.segments.map(id => shortest(id)).filter((path): path is Path => !!path)
    .sort((a, b) => a.kilometers - b.kilometers)[0];
  return alternative ? [primary, alternative] : [primary];
}

export function candidateRoutes(scenario: Scenario, supplierId: string, campId: string, limit = 2, from?: Coordinates): DeliveryRoute[] {
  const supplier = scenario.suppliers.find(entry => entry.id === supplierId);
  const camp = scenario.camps.find(entry => entry.id === campId);
  if (!supplier || !camp || camp.access === "Closed" || (!from && supplier.access === "Closed")) return [];
  return findPaths(scenario, from ?? supplier.location, camp.location, limit).map((route, index) => ({
    ...route, id: `RTE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, supplierId, campId,
    name: `${camp.name} · ${index ? "alternative" : "simulated corridor"}`, risk: "Medium",
    status: index ? "Alternative" : "Proposed", restriction: "Checked against active simulated road restrictions",
    source: "simulated-network", updated: new Date().toISOString(),
  }));
}

export function bestRoute(scenario: Scenario, supplierId: string, campId: string): DeliveryRoute | undefined {
  const existing = scenario.routes.filter(route => route.supplierId === supplierId && route.campId === campId && routeFeasible(route, scenario.restrictions))
    .sort((a, b) => a.minutes - b.minutes || a.id.localeCompare(b.id))[0];
  return existing ?? candidateRoutes(scenario, supplierId, campId, 1)[0];
}
