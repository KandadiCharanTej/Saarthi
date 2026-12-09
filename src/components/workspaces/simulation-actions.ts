import { AlertTriangle, Boxes, CloudRain, GitBranch, ListPlus, ShieldCheck, Truck } from "lucide-react";
import type { Scenario, SimulationEvent } from "@/types/operations";

export type SimulationEventType = SimulationEvent["type"];

export const simulationActions: readonly {
  type: SimulationEventType;
  label: string;
  happened: string;
  aiChecks: string;
  operatorStep: string;
  icon: typeof CloudRain;
}[] = [
  {
    type: "road-block",
    label: "A road becomes blocked",
    happened: "Closes a selected corridor segment due to simulated floodwater or obstruction.",
    aiChecks: "Route Planner checks all active deliveries using that road and searches for feasible diversions.",
    operatorStep: "Review the before-and-after route comparison and approve the safe diversion.",
    icon: AlertTriangle,
  },
  {
    type: "vehicle-breakdown",
    label: "A delivery vehicle breaks down",
    happened: "Marks an active vehicle as broken down and holds its assigned order for reassignment.",
    aiChecks: "Fleet Coordinator searches for an available replacement vehicle with sufficient payload capacity.",
    operatorStep: "Approve the replacement vehicle assignment in the revised plan.",
    icon: Truck,
  },
  {
    type: "supplier-shortage",
    label: "A supplier runs low on stock",
    happened: "Halves unreserved inventory at a warehouse while protecting already-approved reservations.",
    aiChecks: "Supply Finder recalculates remaining stock gaps and identifies backup suppliers.",
    operatorStep: "Review updated shortages and generate supplemental proposals if needed.",
    icon: Boxes,
  },
  {
    type: "supplier-unavailable",
    label: "A supplier becomes unavailable",
    happened: "Disables a warehouse and places unissued reserved orders into replanning.",
    aiChecks: "Supply Finder and Route Planner locate alternate warehouses and new delivery corridors.",
    operatorStep: "Approve the supplier switch in the revised plan.",
    icon: Boxes,
  },
  {
    type: "demand-surge",
    label: "Emergency demand increases",
    happened: "Increases requested supply quantities by 25% and escalates the request to Critical.",
    aiChecks: "Demand Planner reprioritizes the camp and evaluates remaining warehouse stock.",
    operatorStep: "Generate or adjust response plans to cover the higher requirement.",
    icon: ListPlus,
  },
  {
    type: "critical-request",
    label: "A new relief camp requires help",
    happened: "Adds an urgent request for 2,400 L of drinking water and 120 shelter kits.",
    aiChecks: "Demand Planner scores the new critical request against current supply and fleet capacity.",
    operatorStep: "Run AI Coordination or review new proposed relief orders.",
    icon: ListPlus,
  },
  {
    type: "delivery-delay",
    label: "A delivery is delayed",
    happened: "Adds delay minutes to an in-transit order and pauses its GPS movement.",
    aiChecks: "Route Planner checks whether the delay impacts deadlines or requires an alternative corridor.",
    operatorStep: "Monitor updated ETA or adjust vehicle dispatch.",
    icon: Truck,
  },
  {
    type: "delivery-progress",
    label: "Advance a delivery on its route",
    happened: "Advances a dispatched shipment by 25% along its route for quick testing.",
    aiChecks: "Updates simulated GPS coordinates and remaining travel time.",
    operatorStep: "Confirm delivery receipt once the shipment reaches the relief camp.",
    icon: Truck,
  },
  {
    type: "start-flood",
    label: "Escalate flood severity",
    happened: "Increases affected population and requested quantities across the active flood emergency by 15%.",
    aiChecks: "All 7 AI specialists re-evaluate regional exposure, demand, and resource allocation.",
    operatorStep: "Inspect updated priorities and review generated proposals.",
    icon: CloudRain,
  },
  {
    type: "replan",
    label: "Recalculate affected deliveries",
    happened: "Generates a fresh diversion plan for any blocked or replanning-required shipments.",
    aiChecks: "Route Planner and Relief Coordinator compute an alternate supplier, vehicle, and path.",
    operatorStep: "Compare original vs. revised metrics and approve or reject.",
    icon: GitBranch,
  },
  {
    type: "approve-plan",
    label: "Approve revised plan",
    happened: "Records operator approval and resumes affected deliveries on the revised route/vehicle.",
    aiChecks: "Revalidates vehicle compatibility, stock availability, and route restrictions.",
    operatorStep: "Monitor resumed vehicles in Fleet & Deliveries.",
    icon: ShieldCheck,
  },
  {
    type: "reject-plan",
    label: "Reject revised plan",
    happened: "Rejects the proposed diversion and keeps affected orders flagged for manual review.",
    aiChecks: "Preserves current restrictions until a new alternative is chosen.",
    operatorStep: "Adjust suppliers, vehicles, or restrictions and replan.",
    icon: AlertTriangle,
  },
];

export function simulationTargetOptions(scenario: Scenario, type: SimulationEventType, operationId: string) {
  switch (type) {
    case "demand-surge":
      return scenario.requests.map(entry => ({ id: entry.id, label: `${entry.id} · ${scenario.camps.find(camp => camp.id === entry.campId)?.name}` }));
    case "road-block":
      return scenario.routes.filter(route => route.status !== "Blocked").map(entry => ({ id: entry.id, label: `${entry.name}${entry.vehicleId ? ` (Active: ${entry.vehicleId})` : ""}` }));
    case "vehicle-breakdown":
      return scenario.vehicles.filter(entry => entry.status !== "Breakdown").map(entry => ({ id: entry.id, label: `${entry.id} · ${entry.type} (${entry.status})` }));
    case "supplier-shortage":
    case "supplier-unavailable":
      return scenario.suppliers.filter(entry => entry.available).map(entry => ({ id: entry.id, label: entry.name }));
    case "critical-request":
      return scenario.camps.filter(camp => scenario.incidents.find(incident => incident.id === operationId)?.regionIds.includes(camp.regionId)).map(entry => ({ id: entry.id, label: entry.name }));
    case "delivery-progress":
    case "delivery-delay":
      return scenario.orders.filter(order => ["Dispatched", "In transit"].includes(order.status)).map(order => ({ id: order.id, label: `${order.id} · ${order.status}` }));
    default:
      return [];
  }
}

export function buildSimulationEvent(type: SimulationEventType, target: string, operationId: string, delay: number): SimulationEvent {
  switch (type) {
    case "demand-surge": return { type, requestId: target };
    case "road-block": return { type, restrictionId: target };
    case "vehicle-breakdown": return { type, vehicleId: target };
    case "supplier-shortage":
    case "supplier-unavailable": return { type, supplierId: target };
    case "critical-request": return { type, campId: target, incidentId: operationId };
    case "delivery-progress": return { type, orderId: target };
    case "delivery-delay": return { type, orderId: target, minutes: delay };
    default: return { type };
  }
}
