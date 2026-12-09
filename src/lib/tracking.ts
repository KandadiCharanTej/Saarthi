import { DEFAULT_GPS_SPEED } from "@/lib/config";
import { distanceKm } from "@/lib/operations";
import type { Coordinates, DeliveryRoute, ReliefOrder, Scenario } from "@/types/operations";

export const idleClock: NonNullable<Scenario["tracking"]> = { elapsed: 0, speed: DEFAULT_GPS_SPEED };
export function elapsedTime(scenario: Scenario, now: number) {
  const clock = scenario.tracking ?? idleClock;
  return clock.elapsed + (clock.startedAt === undefined ? 0 : Math.max(0, now - clock.startedAt) * clock.speed);
}
const lengths = new WeakMap<Coordinates[], number[]>();
export function interpolate(path: Coordinates[], progress: number): Coordinates {
  if (path.length <= 1) return path[0] ?? [0, 0];
  if (progress >= 1) return path[path.length - 1];
  let offsets = lengths.get(path);
  if (!offsets) {
    offsets = [0];
    for (let i = 1; i < path.length; i++) offsets.push(offsets[i - 1] + distanceKm(path[i - 1], path[i]));
    lengths.set(path, offsets);
  }
  const target = offsets[offsets.length - 1] * Math.max(0, progress);
  let low = 1;
  let high = offsets.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (offsets[middle] >= target) high = middle; else low = middle + 1;
  }
  const fraction = (target - offsets[low - 1]) / (offsets[low] - offsets[low - 1] || 1);
  const a = path[low - 1], b = path[low];
  return [a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction];
}

export function track(scenario: Scenario, order: ReliefOrder, route: DeliveryRoute, now: number) {
  const baseline = order.progress ?? 0;
  const minutes = elapsedTime(scenario, now) - (order.trackingSince ?? 0);
  const fraction = Math.min(1, Math.max(0, baseline / 100 + minutes / (Math.max(1, order.etaMinutes) * 60_000)));
  return { progress: Math.round(fraction * 100), location: interpolate(route.path, fraction),
    remaining: Math.ceil(order.etaMinutes * (1 - fraction) * 60), speed: fraction < 1 && scenario.tracking?.startedAt !== undefined ? (route.kilometers ?? 0) * 60 / Math.max(1, order.etaMinutes) : 0 };
}
export function activeTracks(scenario: Scenario, now: number) {
  return new Map(scenario.orders.flatMap(order => {
    if (!order.vehicleId || !order.stockIssued || !["Dispatched", "In transit"].includes(order.status) || !scenario.tracking) return [];
    const route = scenario.routes.find(row => row.id === order.routeId);
    return route ? [[order.vehicleId, track(scenario, order, route, now)] as const] : [];
  }));
}
export function freezePositions(scenario: Scenario, now: number) {
  const moving = activeTracks(scenario, now);
  if (!moving.size) return scenario;
  return { ...scenario, vehicles: scenario.vehicles.map(vehicle => {
    const gps = moving.get(vehicle.id);
    return gps ? { ...vehicle, location: gps.location, updated: new Date(now).toISOString() } : vehicle;
  }) };
}
export function changeClock(scenario: Scenario, action: "start" | "pause" | "reset" | "speed", speed: number | undefined, now: number): Scenario {
  if (action === "reset") return { ...scenario, tracking: idleClock, orders: scenario.orders.map(order => ({ ...order, trackingSince: 0,
    progress: ["Dispatched", "In transit"].includes(order.status) ? 0 : order.progress })) };
  const current = scenario.tracking ?? idleClock;
  return { ...scenario, tracking: {
    elapsed: elapsedTime(scenario, now), speed: speed ?? current.speed,
    startedAt: action === "pause" ? undefined : action === "start" || current.startedAt !== undefined ? now : undefined,
  } };
}
