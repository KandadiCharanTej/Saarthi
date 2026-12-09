import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { operationId } from "@/data/scenario";
import { simulationSchema } from "@/lib/api-contract";
import { resourceTotals } from "@/lib/operations";
import { optimise } from "@/lib/planning";
import { addAlert, newAlert, simulate } from "@/lib/simulation";
import { limitAnalysis, limitMutation, readJson, RequestError, requestSession, requireSameOrigin, takeAiBudget, validEntityId } from "@/server/http";
import { externalRouting } from "@/server/services/external-routing";
import { executeSwarm, queueSwarm } from "@/server/services/swarm";
import { getWeather, recordWeatherRisk, weatherRisk } from "@/server/services/weather";
import { geminiConfig, geminiGenerator, recommend } from "@/server/services/gemini";
import type { Scenario } from "@/types/operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("weather"), incidentId: z.string().max(100).default(operationId), refresh: z.boolean().optional() }),
  z.object({ action: z.literal("preview"), incidentId: z.string().max(100).default(operationId), events: z.array(simulationSchema).min(1).max(5), demandIncrease: z.number().int().min(1).max(200).optional() }),
]);
function comparison(scenario: Scenario, incidentId: string) {
  const plan = optimise(scenario, incidentId);
  return {
    requests: new Set(plan.deliveries.map(row => row.requestId)).size, vehicles: plan.vehicles, kilometers: plan.kilometers,
    minutes: plan.deliveries.reduce((sum, delivery) => sum + delivery.route.minutes, 0),
    resources: resourceTotals(scenario).map(row => ({ id: row.id, name: row.name, unit: row.unit,
      demand: row.required, shortage: row.shortage, planned: plan.deliveries.flatMap(delivery => delivery.items).filter(item => item.resource === row.id).reduce((sum, item) => sum + item.quantity, 0) })),
  };
}
async function getIntelligence(request: Request) {
  const id = new URL(request.url).searchParams.get("incidentId") ?? operationId;
  if (!validEntityId(id)) return json({ error: "Invalid emergency identifier." }, 400);
  const { repository, id: sessionId } = await requestSession();
  limitAnalysis(sessionId);
  const snapshot = repository.snapshot()!;
  const incident = snapshot.scenario.incidents.find(row => row.id === id);
  if (!incident) return json({ error: "Unknown emergency." }, 404);
  const weather = await getWeather(incident.location);
  return json({ weather, risk: weatherRisk(weather, incident, snapshot.scenario.restrictions.filter(row => row.active).length), routing: externalRouting.health() });
}
async function postIntelligence(request: Request) {
  requireSameOrigin(request);
  const parsed = input.safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "Invalid intelligence request." }, 400);
  const command = parsed.data;
  if (!validEntityId(command.incidentId)) return json({ error: "Invalid emergency identifier." }, 400);
  const { repository, id: sessionId } = await requestSession({ create: false });
  limitMutation(sessionId);
  const snapshot = repository.snapshot()!;
  const incident = snapshot.scenario.incidents.find(row => row.id === command.incidentId);
  if (!incident) return json({ error: "Unknown emergency." }, 404);
  if (command.action === "preview") {
    let hypothetical = structuredClone(snapshot.scenario);
    const consequences: string[] = [];
    for (const event of command.events) {
      if (command.demandIncrease && event.type === "demand-surge") {
        if (!hypothetical.requests.some(row => row.id === event.requestId)) return json({ error: "Choose an existing demand request." }, 409);
        hypothetical.requests = hypothetical.requests.map(row => row.id === event.requestId ? { ...row, priority: "Critical",
          items: row.items.map(item => ({ ...item, quantity: Math.min(1_000_000, Math.ceil(item.quantity * (1 + command.demandIncrease! / 100))) })) } : row);
        consequences.push(`${event.requestId} demand increased by ${command.demandIncrease}% in preview.`);
        continue;
      }
      if (["approve-plan", "reject-plan", "delivery-progress"].includes(event.type)) return json({ error: "Choose a hypothetical disruption." }, 400);
      const evaluated = simulate(hypothetical, event, incident.id);
      if (evaluated.scenario === hypothetical) return json({ error: evaluated.message }, 409);
      hypothetical = evaluated.scenario;
      consequences.push(evaluated.message);
    }
    const before = comparison(snapshot.scenario, incident.id);
    const revised = comparison(hypothetical, incident.id);
    const affected = hypothetical.orders.filter(order => snapshot.scenario.orders.find(row => row.id === order.id)?.status !== order.status).map(row => row.id);
    let analysis = { source: "Deterministic calculation", summary: affected.length ? "Review affected deliveries before applying this disruption." : "Review resource changes and continue monitoring unaffected deliveries." };
    const config = geminiConfig();
    const generator = config.key && takeAiBudget(sessionId) ? geminiGenerator(config) : undefined;
    if (generator) try {
      const finding = await recommend(generator, "Explain the hypothetical resource and delivery tradeoffs from supplied numbers. Do not prescribe actions beyond reviewing the preview. Return empty holdProposals.", { before, revised, affected, evidenceIds: affected }, Math.min(config.timeout, 4500));
      if (!finding.evidenceIds.some(id => !affected.includes(id))) analysis = { source: `Gemini · ${config.model}`, summary: finding.summary };
    } catch { /* The computed preview remains available. */ }
    return json({ revision: snapshot.revision, before, after: revised, consequences, affected, analysis });
  }
  const weather = await getWeather(incident.location, command.refresh);
  const risk = weatherRisk(weather, incident, snapshot.scenario.restrictions.filter(row => row.active).length);
  if (risk && weather.current && snapshot.scenario.weatherRisk?.[incident.id] !== risk.level && Date.now() - Date.parse(weather.fetchedAt ?? "") < 10 * 60_000) {
    const stored = repository.mutate({ id: randomUUID(), signature: "weather-risk" }, scenario => {
      const updated = recordWeatherRisk(scenario, incident.id, risk.level);
      if (!updated.changed) return { scenario: updated.scenario, result: { ok: true, message: "Weather baseline current." } };
      const alert = newAlert("Weather warning", `Operational weather estimate · ${risk.level}`, `${incident.name}. ${risk.recommendation} Application estimate from Open-Meteo.`,
        risk.level === "Critical" ? "Critical" : ["High", "Elevated"].includes(risk.level) ? "High" : "Low", incident.id);
      const next = addAlert(updated.scenario, alert);
      return queueSwarm(next, { incidentId: incident.id, reason: "weather-risk-change", stages: ["weather", "assessment", "demand", "route", "logistics"], key: alert.id });
    });
    const id = stored.result.ok ? stored.result.id : undefined;
    if (id) {
      const useProvider = takeAiBudget(sessionId);
      after(() => executeSwarm(repository, id, undefined, useProvider));
    }
  }
  return json({ weather, risk, routing: externalRouting.health() });
}
function guard(handler: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    try { return await handler(request); }
    catch (issue) {
      if (issue instanceof RequestError) return json({ error: issue.message }, issue.status);
      console.error("ReliefSwarm intelligence request failed.");
      return json({ error: "The intelligence service is temporarily unavailable." }, 500);
    }
  };
}
export const GET = guard(getIntelligence);
export const POST = guard(postIntelligence);
