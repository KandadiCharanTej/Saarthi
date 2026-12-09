import { z } from "zod";
import { orderWeight, requestLevels, reserveStatuses, stockLevels } from "@/lib/operations";
import { assessDemand, optimise, rankSuppliers, rankVehicles, type DeliveryProposal } from "@/lib/planning";
import { candidateRoutes, routeFeasible } from "@/lib/routing";
import type { Scenario } from "@/types/operations";
import type { Recommendation } from "./gemini";

export const specialists = ["weather", "assessment", "demand", "supplier", "fleet", "route", "logistics"] as const;
export type Specialist = typeof specialists[number];
export const instructions: Record<Specialist, string> = {
  weather: "Weather Intelligence. Interpret the dated scenario bulletin and identify conditional weather disruptions, monitoring priorities and affected areas.",
  assessment: "Disaster Assessment. Use weather handover, regional access, camp occupancy and exposure to identify response priorities and gaps in the evidence.",
  demand: "Demand Prioritisation. Interpret deterministic scores and explain humanitarian urgency, remaining shortages and deadline tradeoffs.",
  supplier: "Supplier Intelligence. Explain feasible allocations, stock commitments and alternatives. Flag credible warehouse or inventory conflicts.",
  fleet: "Fleet Allocation. Explain payload limits, compatibility and alternate vehicles. Flag conflicting assignments or unresolved shipments.",
  route: "Route Intelligence. Assess tool-generated simulated routes, known blockages and diversions. Discuss uncertainty without inventing geography or claiming safety.",
  logistics: "Logistics Coordination. Consolidate the handovers into a plan for operator review. Only hold captured proposals for specific, evidenced concerns beyond normal simulation limitations. Do not hold all plans merely because the incident or road conditions are simulated.",
};
const inputSchema = z.object({
  incidentId: z.string().min(1), revision: z.number().int().positive(), facts: z.array(z.unknown()).max(24),
  evidenceIds: z.array(z.string()), handover: z.array(z.object({ sender: z.string(), summary: z.string(), payload: z.unknown() })),
});

export function proposalId(index: number) { return `proposal-${index + 1}`; }

export function agentInput(agent: Specialist, scenario: Scenario, incidentId: string, revision: number, plan: ReturnType<typeof optimise>, handover: z.input<typeof inputSchema>["handover"], diversion?: Scenario["comparison"]) {
  const incident = scenario.incidents.find(entry => entry.id === incidentId)!;
  const regions = scenario.regions.filter(region => incident.regionIds.includes(region.id));
  const camps = scenario.camps.filter(camp => incident.regionIds.includes(camp.regionId));
  const requests = scenario.requests.filter(request => request.incidentId === incident.id);
  const sample = plan.deliveries.slice(0, 8);
  const compact = sample.map((delivery, index) => ({
    id: proposalId(index), requestId: delivery.requestId, supplierId: delivery.supplierId,
    vehicleId: delivery.vehicle.id, routeId: delivery.route.id, items: delivery.items, minutes: delivery.route.minutes,
  }));
  const evidence = new Set([incidentId, ...regions.map(row => row.id), ...camps.map(row => row.id), ...requests.map(row => row.id)]);
  const sources: Record<Specialist, () => { facts: unknown[]; tools: string[]; summary: string; limitations?: string }> = {
    weather: () => ({ facts: [{ id: incident.id, bulletin: incident.weather, time: incident.updated, source: "simulated bulletin", regions: regions.map(region => region.name) }],
      tools: ["Read scenario weather"], summary: incident.weather || "No scenario weather bulletin recorded.", limitations: "Weather is simulated. The timestamp is the scenario record date." }),
    assessment: () => ({ facts: [{ severity: incident.severity, population: incident.population, risk: incident.risk }, ...regions.slice(0, 10), ...camps.slice(0, 8)],
      tools: ["Read incident, regions and camps"], summary: `${incident.severity} incident across ${regions.length} regions, ${camps.length} linked camps, and ${incident.population} estimated affected people.` }),
    demand: () => {
      const ranked = requests.map(request => assessDemand(scenario, request)).sort((a, b) => b.score - a.score).slice(0, 12);
      return { facts: ranked, tools: ["Assess and rank demand"], summary: ranked.length ? `${ranked[0].requestId} ranks first at ${ranked[0].score}/100. ${plan.totalDemand} outstanding units in scope.` : "No requests in scope." };
    },
    supplier: () => ({ facts: sample.map((delivery, index) => {
      const request = requests.find(entry => entry.id === delivery.requestId)!;
      const item = delivery.items[0];
      return { ...compact[index], alternatives: rankSuppliers(scenario, request, item.resource, item.quantity).slice(0, 3) };
    }), tools: ["Rank suppliers", "Check unreserved inventory"], summary: `${new Set(sample.map(delivery => delivery.supplierId)).size} warehouses in the reviewed proposals. ${plan.unfulfilled} units remain outside the allocation.` }),
    fleet: () => ({ facts: sample.map((delivery, index) => ({ ...compact[index], payloadKg: orderWeight(delivery), capacityKg: delivery.vehicle.capacity,
      alternatives: rankVehicles(scenario, delivery.supplierId, delivery.items, delivery.route).slice(0, 3).map(entry => ({ id: entry.vehicle.id, reason: entry.reason })) })),
      tools: ["Check payload and compatibility", "Rank eligible vehicles"], summary: `${plan.vehicles} vehicles fit projected eligible shipments. Existing commitments are excluded.` }),
    route: () => ({ facts: [...sample.slice(0, 4).map((delivery, index) => ({ ...compact[index], distanceKm: delivery.route.kilometers,
      feasible: routeFeasible(delivery.route, scenario.restrictions), alternatives: candidateRoutes(scenario, delivery.supplierId, delivery.route.campId).map(route => ({ km: route.kilometers, minutes: route.minutes })) })),
      ...scenario.restrictions.filter(entry => entry.active).slice(0, 6), ...(diversion ? [diversion] : [])],
      tools: ["Validate segments", "Find simulated network alternatives"],
      summary: diversion ? `${diversion.impacted ?? 0} impacted shipments. Diversion estimate ${diversion.original.minutes} to ${diversion.revised.minutes} minutes.` : `${sample.filter(delivery => routeFeasible(delivery.route, scenario.restrictions)).length} feasible sampled routes.`,
      limitations: "Distances and durations use the simulated road network." }),
    logistics: () => ({ facts: [...compact, { unfulfilled: plan.unfulfilled, conflicts: validateProposals(scenario, plan.deliveries), diversion }],
      tools: ["Consolidate allocation", "Validate proposed orders"], summary: `${plan.deliveries.length} feasible candidates and ${plan.unfulfilled} unplanned units. Human approval is required.` }),
  };
  for (const delivery of compact) for (const id of [delivery.id, delivery.requestId, delivery.supplierId, delivery.vehicleId, delivery.routeId]) evidence.add(id);
  for (const restriction of scenario.restrictions.filter(entry => entry.active)) evidence.add(restriction.id);
  const result = sources[agent]();
  const data = inputSchema.parse({ incidentId, revision, facts: result.facts, evidenceIds: [...evidence], handover });
  const fallback: Recommendation = { summary: result.summary, evidenceIds: [incidentId], uncertainty: result.limitations ?? "Based on the current exercise records.", holdProposals: [] };
  return { data, fallback, tools: result.tools };
}

export function validateProposals(scenario: Scenario, deliveries: DeliveryProposal[]) {
  const vehicles = new Set<string>();
  const supply = new Map<string, number>();
  const demand = new Map<string, number>();
  const conflicts: string[] = [];
  for (const [index, delivery] of deliveries.entries()) {
    const id = proposalId(index);
    const vehicle = scenario.vehicles.find(entry => entry.id === delivery.vehicle.id);
    const request = scenario.requests.find(entry => entry.id === delivery.requestId);
    if (!request || delivery.route.supplierId !== delivery.supplierId || delivery.route.campId !== request.campId ||
      !routeFeasible(delivery.route, scenario.restrictions)) conflicts.push(`${id}: unavailable or mismatched route`);
    if (!vehicle || vehicles.has(vehicle.id) || !["Available", "Delivered"].includes(vehicle.status) ||
      orderWeight(delivery) > vehicle.capacity || (vehicle.type === "Ambulance" && delivery.items.some(item => !["medicine", "first-aid"].includes(item.resource))) ||
      scenario.orders.some(order => order.vehicleId === vehicle.id && reserveStatuses.includes(order.status))) conflicts.push(`${id}: incompatible, overloaded or committed vehicle`);
    vehicles.add(delivery.vehicle.id);
    for (const item of delivery.items) {
      const stockKey = `${delivery.supplierId}/${item.resource}`;
      const demandKey = `${delivery.requestId}/${item.resource}`;
      const used = (supply.get(stockKey) ?? 0) + item.quantity;
      const planned = (demand.get(demandKey) ?? 0) + item.quantity;
      supply.set(stockKey, used);
      demand.set(demandKey, planned);
      const levels = requestLevels(scenario, delivery.requestId, item.resource);
      if (!Number.isInteger(item.quantity) || item.quantity <= 0 || used > stockLevels(scenario, delivery.supplierId, item.resource).available)
        conflicts.push(`${id}: inadequate eligible stock`);
      if (planned > levels.remaining - levels.reserved) conflicts.push(`${id}: request would be overallocated`);
    }
  }
  return conflicts;
}
