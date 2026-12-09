import assert from "node:assert/strict";
import { test } from "node:test";
import { operationId } from "@/data/scenario";
import { routeFeasible } from "@/lib/routing";
import { simulate } from "@/lib/simulation";
import { activeTracks, changeClock, elapsedTime, interpolate } from "@/lib/tracking";
import { seedScenario } from "@/server/db/seed";
import { routingService } from "@/server/services/external-routing";
import { recordWeatherRisk, weatherRisk, weatherService } from "@/server/services/weather";
import { triggerFor } from "@/server/services/swarm";

test("weather validates live data, retains cache on failure and deduplicates risk transitions", async () => {
  let time = 0;
  const good = { current: { time: "2026-12-09T08:00", interval: 900, temperature_2m: 25, relative_humidity_2m: 60, precipitation: 4, rain: 4,
    wind_speed_10m: 24, wind_direction_10m: 45, weather_code: 63 },
  hourly: { time: ["2026-12-09T08:00"], precipitation: [4], temperature_2m: [25], weather_code: [63] } };
  const service = weatherService(async () => Response.json(time ? {} : good), 50, () => time);
  const report = await service([17.4, 78.5]);
  assert.equal(report.state, "Live API");
  time += 300_001;
  const cached = await service([17.4, 78.5]);
  assert.equal(cached.state, "Cached");
  assert.equal(cached.current?.rain, 4);
  const unavailable = weatherService(async (_, init) => new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("timeout")));
  }), 10);
  const keepAlive = setInterval(() => undefined, 100);
  try { assert.equal((await unavailable([17.4, 78.5])).state, "Unavailable"); }
  finally { clearInterval(keepAlive); }
  const scenario = seedScenario();
  const risk = weatherRisk(report, scenario.incidents[0], 1)!;
  assert.equal(risk.level, "High");
  const first = recordWeatherRisk(scenario, operationId, risk.level);
  assert.equal(first.changed, true);
  assert.equal(recordWeatherRisk(first.scenario, operationId, risk.level).changed, false);
});

test("OSRM validates geometry, rejects external routes near simulated closures, and labels fallback", async () => {
  const scenario = { ...seedScenario(), restrictions: [] };
  const supplier = scenario.suppliers[0];
  const camp = scenario.camps[0];
  const middle: [number, number] = [(supplier.location[0] + camp.location[0]) / 2, (supplier.location[1] + camp.location[1]) / 2];
  const mock = routingService(async () => Response.json({ code: "Ok", routes: [{ distance: 6200, duration: 840,
    geometry: { type: "LineString", coordinates: [supplier.location, camp.location].map(([lat, lng]) => [lng, lat]) } }] }));
  const route = (await mock.plan(scenario, supplier.id, camp.id)).routes[0];
  assert.equal(route.source, "external");
  assert.equal(route.kilometers, 6.2);
  const blocked = { ...scenario, restrictions: [{ id: "RD-test", name: "Exercise closure", location: middle, reason: "Exercise", active: true, segmentId: "sim-segment" }] };
  assert.equal(routeFeasible(route, blocked.restrictions), false);
  const result = await mock.plan(blocked, supplier.id, camp.id);
  assert.ok(result.routes.length);
  assert.ok(result.routes.every(row => row.source === "simulated-network"));
  const broken = routingService(async () => Response.json({ code: "Ok", routes: [{ distance: 100, duration: 10, geometry: { type: "LineString", coordinates: [[999, 999]] } }] }));
  assert.equal((await broken.plan(scenario, supplier.id, camp.id)).source, "Simulated network fallback");
  assert.deepEqual((await broken.plan({ ...scenario, camps: scenario.camps.map(row => ({ ...row, access: "Closed" })) }, supplier.id, camp.id)).routes, []);
});

test("GPS follows physical segment lengths and preserves position through pause and resume", () => {
  assert.deepEqual(interpolate([[0, 0], [0, 1], [0, 4]], .5), [0, 2]);
  const seed = seedScenario();
  const started = changeClock(seed, "start", 60, 1000);
  const paused = changeClock(started, "pause", undefined, 5000);
  assert.equal(elapsedTime(paused, 9000), 240_000);
  const positions = activeTracks(paused, 9000);
  assert.deepEqual(activeTracks(paused, 12_000), positions);
  const resumed = changeClock(paused, "start", 60, 20_000);
  assert.ok([...activeTracks(resumed, 22_000)].some(([id, gps]) => gps.progress > positions.get(id)!.progress));
  assert.equal(elapsedTime(changeClock(resumed, "reset", undefined, 23_000), 50_000), 0);
});

test("hypothetical disruptions preserve input and applied disruptions select targeted agents", () => {
  const original = seedScenario();
  const source = JSON.stringify(original);
  const unavailable = { type: "supplier-unavailable", supplierId: "SUP-08" } as const;
  const allocation = simulate(original, unavailable, operationId).scenario;
  assert.equal(allocation.suppliers.find(row => row.id === unavailable.supplierId)?.available, false);
  assert.ok(allocation.orders.some(row => row.supplierId === unavailable.supplierId && row.status === "Replanning required"));
  assert.ok(triggerFor({ action: "runSimulation", event: unavailable }, allocation)?.stages.includes("supplier"));
  const order = original.orders.find(row => row.status === "In transit")!;
  const delay = { type: "delivery-delay", orderId: order.id, minutes: 25 } as const;
  const delayed = simulate(original, delay, operationId).scenario;
  assert.equal(delayed.orders.find(row => row.id === order.id)?.etaMinutes, order.etaMinutes + 25);
  assert.ok(triggerFor({ action: "runSimulation", event: delay }, delayed)?.stages.includes("route"));
  assert.equal(JSON.stringify(original), source);
});
