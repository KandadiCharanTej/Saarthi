export type Coordinates = [number, number];
export const priorities = ["Critical", "High", "Medium", "Low"] as const;
export type Priority = typeof priorities[number];
export const incidentTypes = ["Flood", "Cyclone", "Earthquake", "Wildfire", "Severe storm", "Supply disruption"] as const;
export const incidentStatuses = ["Monitoring", "Responding", "Contained", "Closed"] as const;
export const vehicleTypes = ["Supply truck", "Mini truck", "Ambulance", "Emergency van", "Utility vehicle"] as const;
export const vehicleStatuses = ["Available", "Assigned", "In transit", "Delivered", "Unavailable", "Breakdown"] as const;
export const orderStatuses = ["Draft", "Pending approval", "Approved", "Assigned", "Dispatched", "In transit", "Delivered", "Cancelled"] as const;
export const alertCategories = ["Weather warning", "Critical supply shortage", "Road blockage", "Vehicle breakdown", "High-priority request", "Delivery delay", "Agent failure", "Approval required"] as const;
export type OrderStatus = typeof orderStatuses[number];
export type VehicleStatus = typeof vehicleStatuses[number];

export const resourceIds = ["water", "food", "medicine", "first-aid", "blankets", "shelter", "hygiene"] as const;
export type ResourceId = typeof resourceIds[number];
export interface Resource { id: ResourceId; name: string; unit: string; weightKg: number; color: string }
export interface ItemQuantity { resource: ResourceId; quantity: number }
export interface AffectedRegion { id: string; name: string; location: Coordinates; population: number; radius: number; severity: Priority }
export interface ReliefCamp { id: string; name: string; regionId: string; location: Coordinates; capacity: number }
export interface OperationalEvent { id: string; title: string; detail: string; time: string; severity: Priority; entityId?: string }
export interface EmergencyIncident {
  id: string; name: string; type: typeof incidentTypes[number]; severity: Priority; status: typeof incidentStatuses[number];
  location: Coordinates; regionIds: string[]; population: number; updated: string;
  weather: string; risk: string; infrastructure: string; recommendation: string;
}
export interface ReliefRequest { id: string; incidentId: string; campId: string; items: ItemQuantity[]; priority: Priority; created: string }
export interface InventoryRecord { resource: ResourceId; total: number }
export interface Supplier {
  id: string; name: string; area: string; location: Coordinates; available: boolean; reliability: number; contact: string;
  inventory: InventoryRecord[];
}
export interface Vehicle {
  id: string; type: typeof vehicleTypes[number]; capacity: number; driver: string; location: Coordinates;
  area: string; status: VehicleStatus; updated: string;
}
export type RouteStatus = "Original" | "Alternative" | "Blocked" | "Proposed";
export interface DeliveryRoute {
  id: string; name: string; supplierId: string; campId: string; path: Coordinates[]; minutes: number;
  risk: Priority; status: RouteStatus; restriction: string; vehicleId?: string; avoids?: Coordinates;
}
export interface RoadRestriction { id: string; name: string; location: Coordinates; reason: string; active: boolean }
export interface ReliefOrder {
  id: string; requestId: string; supplierId: string; vehicleId?: string; items: ItemQuantity[];
  priority: Priority; status: OrderStatus; etaMinutes: number; history: OperationalEvent[];
}
export type AgentStatus = "Ready" | "Running" | "Complete" | "Needs review" | "Failed";
export interface Agent { id: string; name: string; specialty: string; dependencies: string[] }
export interface AgentTask { agentId: string; task: string; input: string }
export interface AgentExecution extends AgentTask {
  id: string; source: "demonstration" | "provider"; status: AgentStatus; time: string; output: string; decision: string; warning?: string;
}
export interface Alert extends OperationalEvent { category: typeof alertCategories[number]; read: boolean }
export type SimulationEvent =
  | { type: "start-flood" }
  | { type: "demand-surge"; requestId: string }
  | { type: "road-block"; restrictionId: string }
  | { type: "vehicle-breakdown"; vehicleId: string }
  | { type: "supplier-shortage"; supplierId: string }
  | { type: "critical-request"; campId: string; incidentId: string }
  | { type: "replan" }
  | { type: "approve-plan" };
export interface PlanSnapshot { name: string; routeId: string; minutes: number; fulfilment: number; utilisation: number }
export interface Scenario {
  incidents: EmergencyIncident[]; regions: AffectedRegion[]; camps: ReliefCamp[]; requests: ReliefRequest[];
  suppliers: Supplier[]; vehicles: Vehicle[]; routes: DeliveryRoute[]; restrictions: RoadRestriction[];
  orders: ReliefOrder[]; alerts: Alert[]; events: OperationalEvent[];
  executions: AgentExecution[]; swarmStatus: "Ready" | "Running" | "Paused" | "Complete"; swarmCursor: number;
  conflictResolved: boolean; comparison?: { original: PlanSnapshot; revised: PlanSnapshot; approved: boolean };
}
export interface Preferences { operationId: string; compact: boolean; notifications: boolean }
