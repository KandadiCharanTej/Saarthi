import type { Agent, AgentExecution, Coordinates, ItemQuantity, OrderStatus, Resource, Scenario, Vehicle } from "@/types/operations";
import { priorities, resourceIds, vehicleTypes } from "@/types/operations";

export const operationName = "Operation SafeReach";
export const operationId = "INC-2401";
export const center: Coordinates = [17.402, 78.474];
export const seedTime = "2026-07-14T05:10:00.000Z";
export const resources: Resource[] = [
  { id: "water", name: "Drinking water", unit: "L", weightKg: 1, color: "#38bdf8" },
  { id: "food", name: "Food packets", unit: "packs", weightKg: 0.4, color: "#2dd4bf" },
  { id: "medicine", name: "Medicines", unit: "packs", weightKg: 0.15, color: "#818cf8" },
  { id: "first-aid", name: "First-aid kits", unit: "kits", weightKg: 0.8, color: "#fbbf24" },
  { id: "blankets", name: "Blankets", unit: "pcs", weightKg: 0.9, color: "#60a5fa" },
  { id: "shelter", name: "Temporary shelter kits", unit: "kits", weightKg: 8, color: "#a78bfa" },
  { id: "hygiene", name: "Hygiene kits", unit: "kits", weightKg: 0.65, color: "#34d399" },
];
export const hospitals: { id: string; name: string; location: Coordinates }[] = [
  { id: "HSP-1", name: "Osmania General Hospital", location: [17.3747, 78.4732] },
  { id: "HSP-2", name: "Gandhi Hospital", location: [17.4241, 78.5042] },
  { id: "HSP-3", name: "KIMS Secunderabad", location: [17.4373, 78.4798] },
];
export const agents: Agent[] = [
  { id: "weather", name: "Weather Intelligence", specialty: "Forecasts and weather warnings", dependencies: [] },
  { id: "assessment", name: "Disaster Assessment", specialty: "Exposure and disruption assessment", dependencies: ["weather"] },
  { id: "demand", name: "Demand Prioritisation", specialty: "Critical requests and unmet needs", dependencies: ["assessment"] },
  { id: "supplier", name: "Supplier Intelligence", specialty: "Availability and stock reservations", dependencies: ["demand"] },
  { id: "fleet", name: "Fleet Allocation", specialty: "Vehicle availability and payload", dependencies: ["supplier"] },
  { id: "route", name: "Route Intelligence", specialty: "Closures and route alternatives", dependencies: ["assessment", "fleet"] },
  { id: "logistics", name: "Logistics Coordination", specialty: "Relief orders and dispatch readiness", dependencies: ["supplier", "route"] },
  { id: "orchestrator", name: "Swarm Orchestrator", specialty: "Workflow coordination and approval", dependencies: ["logistics"] },
];
export const seedExecutions: AgentExecution[] = [
  { id: "DEMO-WEATHER", agentId: "weather", source: "demonstration", status: "Complete", time: "2026-07-14T05:02:00Z", task: "Review flood exposure", input: "Fictional monsoon bulletin", output: "Amber rainfall warning across the response area", decision: "Monitor low crossings along the Musi River" },
  { id: "DEMO-ROUTE", agentId: "route", source: "demonstration", status: "Needs review", time: "2026-07-14T05:06:00Z", task: "Screen the eastern corridor", input: "Three simulated road restrictions", output: "One proposed diversion requires operator review", decision: "Review the Uppal diversion before dispatch", warning: "Simulated route requires human review" },
  { id: "DEMO-DEMAND", agentId: "demand", source: "demonstration", status: "Complete", time: "2026-07-14T05:08:00Z", task: "Review unmet essentials", input: "Twenty seeded relief requests", output: "Camp-level stock gaps identified", decision: "Prioritise drinking water and shelter kits" },
];

const regions: Scenario["regions"] = [
  { id: "REG-01", name: "Uppal", location: [17.4023, 78.5552], population: 8200, severity: "Critical", radius: 1950 },
  { id: "REG-02", name: "Amberpet", location: [17.3939, 78.5142], population: 6600, severity: "High", radius: 1530 },
  { id: "REG-03", name: "Chaderghat", location: [17.3763, 78.4921], population: 5700, severity: "Critical", radius: 1360 },
  { id: "REG-04", name: "Bahadurpura", location: [17.3544, 78.4538], population: 4300, severity: "High", radius: 1640 },
];
const camps: Scenario["camps"] = [
  { id: "CAMP-01", name: "Uppal Community Centre", regionId: "REG-01", location: [17.412, 78.558], capacity: 2100 },
  { id: "CAMP-02", name: "Amberpet Relief Centre", regionId: "REG-02", location: [17.407, 78.519], capacity: 1600 },
  { id: "CAMP-03", name: "Chaderghat Municipal School", regionId: "REG-03", location: [17.381, 78.500], capacity: 1450 },
  { id: "CAMP-04", name: "Bahadurpura Transit Camp", regionId: "REG-04", location: [17.349, 78.466], capacity: 1150 },
  { id: "CAMP-05", name: "Nagole Relief Camp", regionId: "REG-01", location: [17.371, 78.558], capacity: 1800 },
];
const warehouses: { name: string; area: string; location: Coordinates }[] = [
  { name: "Secunderabad Food Bank", area: "Secunderabad", location: [17.454, 78.502] },
  { name: "MedPlus Regional Depot", area: "Nacharam", location: [17.435, 78.558] },
  { name: "Hyderabad Water Board Depot", area: "Mehdipatnam", location: [17.393, 78.443] },
  { name: "Deccan Relief Warehouse", area: "Kukatpally", location: [17.463, 78.426] },
  { name: "Musi Community Supplies", area: "Malakpet", location: [17.369, 78.517] },
  { name: "Telangana Shelter Logistics", area: "LB Nagar", location: [17.350, 78.553] },
  { name: "East Zone Essentials", area: "Boduppal", location: [17.419, 78.586] },
  { name: "City Health Reserve", area: "Begum Bazaar", location: [17.374, 78.460] },
];
const suppliers = warehouses.map((warehouse, index) => ({
  ...warehouse, id: `SUP-0${index + 1}`, available: index !== 6, reliability: 98 - index * 2,
  contact: "Demo operations desk",
  inventory: resourceIds.map((resource, resourceIndex) => ({
    resource,
    total: [1450, 1300, 68, 96, 420, 22, 355][resourceIndex] + ((index + resourceIndex) % 4) * [290, 330, 22, 17, 100, 8, 60][resourceIndex],
  })),
}));
const vehicleStates: Vehicle["status"][] = ["In transit", "In transit", "Assigned", "Assigned", "Available", "Available", "Available", "Available", "Delivered", "Delivered", "Breakdown", "Unavailable"];
const vehiclePositions: { area: string; location: Coordinates }[] = [
  { area: "Tarnaka", location: [17.420, 78.539] },
  { area: "Somajiguda", location: [17.422, 78.452] },
  { area: "Attapur", location: [17.369, 78.433] },
  { area: "Balanagar", location: [17.473, 78.448] },
  { area: "Dilsukhnagar", location: [17.364, 78.533] },
  { area: "Saroornagar", location: [17.343, 78.529] },
  { area: "Ramnagar", location: [17.416, 78.504] },
  { area: "Koti", location: [17.385, 78.481] },
  { area: camps[3].name, location: camps[3].location },
  { area: camps[4].name, location: camps[4].location },
  { area: "Nampally", location: [17.394, 78.464] },
  { area: "Begumpet", location: [17.444, 78.463] },
];
const vehicles = vehicleStates.map((status, index): Vehicle => {
  return {
    id: `RS-${String(index + 1).padStart(3, "0")}`, type: vehicleTypes[index % vehicleTypes.length], capacity: [4500, 2200, 650, 1600, 1300][index % 5],
    driver: `Demo operator ${String(index + 1).padStart(2, "0")}`, status, updated: seedTime, ...vehiclePositions[index],
  };
});

const quantityByResource = [4150, 1800, 510, 325, 620, 280, 390];
const requests = Array.from({ length: 20 }, (_, index) => {
  const resourceIndex = index % resourceIds.length;
  const camp = camps[index % camps.length];
  const items: ItemQuantity[] = [{ resource: resourceIds[resourceIndex], quantity: quantityByResource[resourceIndex] + index * 11 }];
  if ([0, 4, 8, 12, 16].includes(index)) items.push({ resource: "hygiene", quantity: 240 + index * 5 });
  return {
    id: `REQ-${String(index + 1).padStart(3, "0")}`, incidentId: index === 15 ? "INC-2402" : index === 18 ? "INC-2403" : operationId,
    campId: camp.id, items, priority: priorities[[0, 1, 0, 2, 1, 0, 2, 0, 3, 1, 2, 1, 0, 3, 1, 2, 0, 1, 2, 3][index]],
    created: new Date(Date.parse(seedTime) - (65 - index * 3) * 60_000).toISOString(),
  };
});
const orderStates: OrderStatus[] = ["In transit", "In transit", "Assigned", "Dispatched", "Pending approval", "Pending approval", "Draft", "Approved", "Delivered", "Delivered"];
const orders = orderStates.map((status, index) => {
  const request = requests[index];
  const supplier = suppliers[index % suppliers.length];
  const item = request.items[0];
  const id = `REL-${String(index + 1).padStart(3, "0")}`;
  const etaMinutes = 23 + index * 4;
  const phases: OrderStatus[] = ["Draft", "Pending approval", "Approved", "Assigned", "Dispatched", "In transit", "Delivered"];
  const history = phases.slice(0, phases.indexOf(status) + 1).map((phase, phaseIndex) => ({
    id: `${id}-${phaseIndex}`, title: phase, detail: "Seeded operation timeline",
    time: new Date(Date.parse(seedTime) - (phase === "Delivered" ? index - 6 : 58 - phaseIndex * 7 - index) * 60_000).toISOString(),
    severity: request.priority,
  }));
  return {
    id, requestId: request.id, supplierId: supplier.id,
    vehicleId: [0, 1, 2, 3, 8, 9].includes(index) ? vehicles[index].id : undefined,
    items: [{ resource: item.resource, quantity: Math.min([1300, 1050, 55, 75, 265, 22, 155][index % 7], item.quantity) }],
    priority: request.priority, status, etaMinutes, history,
  };
});
const restrictions: Scenario["restrictions"] = [
  { id: "RD-01", name: "Uppal–Nagole crossing", location: [17.391, 78.548], reason: "Floodwater across low-lying carriageway", active: true },
  { id: "RD-02", name: "Chaderghat bridge approach", location: [17.378, 78.485], reason: "Bridge approach under inspection", active: true },
  { id: "RD-03", name: "Bahadurpura underpass", location: [17.351, 78.450], reason: "Standing water at the underpass", active: true },
];
const routes: Scenario["routes"] = [
  { id: "RTE-01", name: "Uppal primary corridor", supplierId: "SUP-01", campId: "CAMP-01", path: [[17.454, 78.502], [17.444, 78.508], [17.434, 78.528], [17.420, 78.539], [17.412, 78.558]], minutes: 32, risk: "Medium", status: "Original", restriction: "Congestion near Tarnaka", vehicleId: "RS-001" },
  { id: "RTE-02", name: "Uppal northern diversion", supplierId: "SUP-01", campId: "CAMP-01", path: [[17.454, 78.502], [17.454, 78.534], [17.447, 78.553], [17.429, 78.567], [17.412, 78.558]], minutes: 41, risk: "Low", status: "Alternative", restriction: "Narrow approach at the relief centre", avoids: [17.391, 78.548] },
  { id: "RTE-03", name: "Nagole low crossing", supplierId: "SUP-05", campId: "CAMP-05", path: [[17.369, 78.517], [17.378, 78.531], [17.391, 78.548], [17.371, 78.558]], minutes: 29, risk: "Critical", status: "Blocked", restriction: "Uppal–Nagole crossing flooded" },
  { id: "RTE-04", name: "Amberpet supply corridor", supplierId: "SUP-03", campId: "CAMP-02", path: [[17.393, 78.443], [17.414, 78.451], [17.421, 78.472], [17.419, 78.496], [17.407, 78.519]], minutes: 28, risk: "Medium", status: "Proposed", restriction: "Avoid Chaderghat bridge approach", vehicleId: "RS-002" },
];
const alerts: Scenario["alerts"] = [
  { id: "ALT-01", category: "Critical supply shortage", title: "Shelter demand exceeds available stock", detail: "Review shelter allocations for Uppal and Nagole relief camps.", time: "2026-07-14T05:09:00Z", severity: "Critical", read: false },
  { id: "ALT-02", category: "Road blockage", title: "Uppal–Nagole crossing closed", detail: "Simulated floodwater is blocking the low crossing on the eastern corridor.", time: "2026-07-14T05:07:00Z", severity: "Critical", read: false, entityId: "RD-01" },
  { id: "ALT-03", category: "Approval required", title: "Two relief orders need review", detail: "Review supplier availability and quantities before approving REL-005 and REL-006.", time: "2026-07-14T05:05:00Z", severity: "High", read: false, entityId: "REL-005" },
  { id: "ALT-04", category: "Weather warning", title: "Heavy rainfall outlook", detail: "Fictional bulletin flags intermittent heavy rainfall across Hyderabad's eastern catchment.", time: "2026-07-14T04:54:00Z", severity: "High", read: false, entityId: operationId },
  { id: "ALT-05", category: "Vehicle breakdown", title: "RS-011 unavailable after breakdown", detail: "Simulated mechanical fault. The vehicle is excluded from new assignments.", time: "2026-07-14T04:48:00Z", severity: "High", read: false, entityId: "RS-011" },
  { id: "ALT-06", category: "Delivery delay", title: "Eastern corridor travel time increased", detail: "Review the simulated alternatives before dispatch.", time: "2026-07-14T04:39:00Z", severity: "Medium", read: true },
];

export function createScenario(): Scenario {
  return structuredClone({
    regions, camps, requests, suppliers, vehicles, routes, restrictions, orders, alerts,
    incidents: [
      { id: operationId, name: "Hyderabad Flood Response", type: "Flood", severity: "Critical", status: "Responding", location: center,
        regionIds: regions.map(region => region.id), population: regions.reduce((total, region) => total + region.population, 0), updated: seedTime,
        weather: "29°C · Heavy rain · Amber outlook", risk: "Rising Musi River levels and low-lying crossings", infrastructure: "Three simulated restrictions across eastern and southern corridors",
        recommendation: "Prioritise drinking water and shelter in Uppal and Chaderghat." },
      { id: "INC-2402", name: "Amberpet road access disruption", type: "Supply disruption", severity: "High", status: "Monitoring", location: regions[1].location,
        regionIds: ["REG-02"], population: 1400, updated: seedTime, weather: "28°C · Moderate rain", risk: "Congestion on relief access roads", infrastructure: "Reduced access near the relief centre", recommendation: "Stage reserve vehicles on the northern approach." },
      { id: "INC-2403", name: "South Hyderabad storm cell", type: "Severe storm", severity: "Medium", status: "Monitoring", location: regions[3].location,
        regionIds: ["REG-04"], population: 2100, updated: seedTime, weather: "27°C · Thunderstorms", risk: "Localised power and communications outages", infrastructure: "Intermittent feeder road access", recommendation: "Confirm camp power and medical supply buffers." },
    ],
    events: alerts.map(alert => ({ id: alert.id, title: alert.title, detail: alert.detail, time: alert.time, severity: alert.severity, entityId: alert.entityId })),
    executions: seedExecutions, swarmStatus: "Ready", swarmCursor: 0, conflictResolved: false,
  });
}
