import { createStore } from "zustand/vanilla";
import { agents, operationId, seedExecutions } from "@/data/scenario";
import { changeOrderState } from "./orders";
import { nextId } from "./coordination";
import { demonstrateAgent } from "@/lib/agents";
import { orderWeight, requestLevels, reserveStatuses, stockLevels } from "@/lib/operations";
import { addAlert, changeVehicleStatus, newAlert, simulate } from "@/lib/simulation";
import type { EmergencyIncident, InventoryRecord, OrderStatus, Preferences, ReliefOrder, ReliefRequest, Scenario, SimulationEvent, Supplier, Vehicle } from "@/types/operations";

export type Result = { ok: true; message: string; id?: string } | { ok: false; message: string };
const success = (message: string, id?: string): Result => ({ ok: true, message, id });
const failure = (message: string): Result => ({ ok: false, message });
const now = () => new Date().toISOString();
const defaults: Preferences = { operationId, compact: false, notifications: true };

interface OperationsStore {
  scenario: Scenario;
  preferences: Preferences;
  toast: string;
  saveIncident: (value: Omit<EmergencyIncident, "id" | "updated">, id?: string) => Result;
  saveRequest: (value: Omit<ReliefRequest, "id" | "created">, id?: string) => Result;
  saveSupplier: (value: Omit<Supplier, "id" | "inventory">, id?: string) => Result;
  saveInventory: (id: string, value: InventoryRecord) => Result;
  saveVehicle: (value: Omit<Vehicle, "updated">, id?: string) => Result;
  createOrder: (value: Omit<ReliefOrder, "id" | "status" | "history" | "vehicleId">) => Result;
  changeOrder: (id: string, status: OrderStatus, vehicleId?: string) => Result;
  markRead: (id?: string) => void;
  runSimulation: (event: SimulationEvent) => void;
  runSwarm: () => void;
  pauseSwarm: () => void;
  tickSwarm: () => void;
  resetSwarm: () => void;
  resolveConflict: () => void;
}

export function operationalCommands(scenario: Scenario, activeOperation = operationId) {
  return createStore<OperationsStore>()((set, get) => ({
  scenario,
  preferences: { ...defaults, operationId: activeOperation },
  toast: "",
  saveIncident: (value, id) => {
    const scenario = get().scenario;
    const identifier = id ?? nextId(scenario.incidents, "INC-", 4, 2401);
    const record = { ...value, id: identifier, created: scenario.incidents.find(entry => entry.id === id)?.created ?? now(), updated: now() };
    const incidents = id ? scenario.incidents.map(entry => entry.id === id ? record : entry) : [...scenario.incidents, record];
    set({ scenario: { ...scenario, incidents, events: [{ id: crypto.randomUUID(), title: id ? "Incident updated" : "Incident created", detail: record.name, time: record.updated, severity: record.severity, entityId: identifier }, ...scenario.events] } });
    return success(id ? "Incident updated" : "Incident created", identifier);
  },
  saveRequest: (value, id) => {
    const scenario = get().scenario;
    if (!scenario.incidents.some(entry => entry.id === value.incidentId) || !scenario.camps.some(entry => entry.id === value.campId)) return failure("Choose a valid incident and relief camp.");
    const previous = scenario.requests.find(entry => entry.id === id);
    for (const item of previous?.items ?? []) {
      const current = requestLevels(scenario, previous!.id, item.resource);
      const quantity = value.items.find(entry => entry.resource === item.resource)?.quantity ?? 0;
      if (quantity < current.delivered + current.reserved) return failure("A requested quantity cannot fall below delivered and reserved allocations.");
    }
    if (previous && (previous.campId !== value.campId || previous.incidentId !== value.incidentId) && scenario.orders.some(order => order.requestId === previous.id && order.status !== "Cancelled")) {
      return failure("The destination and incident stay linked while relief orders exist for this request.");
    }
    const identifier = id ?? nextId(scenario.requests, "REQ-");
    const record = { ...value, id: identifier, created: previous?.created ?? now() };
    const requests = id ? scenario.requests.map(entry => entry.id === id ? record : entry) : [...scenario.requests, record];
    const next = { ...scenario, requests };
    set({ scenario: value.priority === "Critical" && previous?.priority !== "Critical"
      ? addAlert(next, newAlert("High-priority request", `${identifier} is critical`, "Review the new critical request in Demand Management.", "Critical", identifier))
      : next });
    return success(id ? "Relief request updated" : "Relief request created", identifier);
  },
  saveSupplier: (value, id) => {
    const scenario = get().scenario;
    const previous = scenario.suppliers.find(entry => entry.id === id);
    const identifier = id ?? nextId(scenario.suppliers, "SUP-", 2);
    const record = { ...previous, ...value, id: identifier, inventory: previous?.inventory ?? [], updated: now() };
    const suppliers = id ? scenario.suppliers.map(entry => entry.id === id ? record : entry) : [...scenario.suppliers, record];
    set({ scenario: { ...scenario, suppliers } });
    return success(id ? "Supplier updated" : "Supplier registered", identifier);
  },
  saveInventory: (id, value) => {
    const scenario = get().scenario;
    const supplier = scenario.suppliers.find(entry => entry.id === id);
    if (!supplier) return failure("Choose a supplier.");
    const stock = stockLevels(scenario, id, value.resource);
    if (value.total < stock.reserved) return failure(`At least ${stock.reserved} units are reserved for active orders.`);
    const threshold = value.lowStock ?? supplier.inventory.find(row => row.resource === value.resource)?.lowStock ?? 50;
    const inventory = [...supplier.inventory.filter(row => row.resource !== value.resource), { ...value, lowStock: threshold }];
    const suppliers = scenario.suppliers.map(entry => entry.id === id ? { ...entry, inventory } : entry);
    const next = { ...scenario, suppliers };
    set({ scenario: value.total - stock.reserved < threshold
      ? addAlert(next, newAlert("Low inventory", `Low ${value.resource} stock at ${supplier.name}`, `Stock is below the ${threshold}-unit threshold.`, "High", id)) : next });
    return success("Inventory updated", id);
  },
  saveVehicle: (value, id) => {
    const scenario = get().scenario;
    const identifier = value.id.trim().toUpperCase();
    if (!id && scenario.vehicles.some(entry => entry.id === identifier)) return failure("That vehicle ID is already registered.");
    const previous = scenario.vehicles.find(entry => entry.id === id);
    const order = scenario.orders.find(entry => entry.vehicleId === id && reserveStatuses.includes(entry.status));
    if (order && orderWeight(order) > value.capacity) return failure("Capacity is below the current order payload.");
    if (order && previous?.status !== value.status && !["Breakdown", "Unavailable"].includes(value.status)) return failure("Use the relief order lifecycle to update this assigned vehicle.");
    if (!order && ["Assigned", "In transit"].includes(value.status)) return failure("Assign a relief order to set this vehicle status.");
    const record = { ...value, id: id ?? identifier, updated: now() };
    const vehicles = id ? scenario.vehicles.map(entry => entry.id === id ? record : entry) : [...scenario.vehicles, record];
    const next = previous && previous.status !== value.status && ["Breakdown", "Unavailable"].includes(value.status)
      ? changeVehicleStatus({ ...scenario, vehicles }, previous.id, value.status) : { ...scenario, vehicles };
    set({ scenario: value.status === "Breakdown" && previous?.status !== "Breakdown"
      ? addAlert(next, newAlert("Vehicle breakdown", `${record.id} reported a breakdown`, "The vehicle is unavailable for new assignments.", "High", record.id)) : next });
    return success(id ? "Vehicle updated" : "Vehicle registered", record.id);
  },
  createOrder: value => {
    const scenario = get().scenario;
    const request = scenario.requests.find(entry => entry.id === value.requestId);
    if (!request || !scenario.suppliers.some(entry => entry.id === value.supplierId)) return failure("Choose a request and supplier.");
    if (value.items.some(item => requestLevels(scenario, request.id, item.resource).remaining < item.quantity)) return failure("Order supplies must match the request and its outstanding quantities.");
    const id = nextId(scenario.orders, "REL-");
    const order: ReliefOrder = { ...value, id, status: "Draft", created: now(), updated: now(), history: [{ id: crypto.randomUUID(), title: "Draft", detail: "Draft created by operator", time: now(), severity: value.priority }] };
    set({ scenario: { ...scenario, orders: [order, ...scenario.orders] } });
    return success("Relief order drafted", id);
  },
  changeOrder: (id, status, vehicleId) => {
    const result = changeOrderState(get().scenario, id, status, { vehicleId });
    if (result.result.ok) set({ scenario: result.scenario });
    return result.result;
  },
  markRead: id => {
    const scenario = get().scenario;
    set({ scenario: { ...scenario, alerts: scenario.alerts.map(alert => !id || id === alert.id ? { ...alert, read: true } : alert) } });
  },
  runSimulation: event => {
    const state = get();
    const result = simulate(state.scenario, event, state.preferences.operationId);
    set({ scenario: result.scenario, toast: result.message });
  },
  runSwarm: () => {
    const scenario = get().scenario;
    if (scenario.swarmStatus === "Running") return;
    const resume = scenario.swarmStatus === "Paused";
    set({ scenario: { ...scenario, swarmStatus: "Running", swarmCursor: resume ? scenario.swarmCursor : 0, conflictResolved: resume && scenario.conflictResolved }, toast: resume ? "Demonstration resumed" : "Demonstration swarm started" });
  },
  pauseSwarm: () => {
    const scenario = get().scenario;
    if (scenario.swarmStatus === "Running") set({ scenario: { ...scenario, swarmStatus: "Paused" }, toast: "Demonstration paused" });
  },
  tickSwarm: () => {
    const state = get();
    const scenario = state.scenario;
    if (scenario.swarmStatus !== "Running" || scenario.swarmCursor >= agents.length) return;
    const execution = demonstrateAgent(scenario, scenario.swarmCursor, state.preferences.operationId);
    const swarmCursor = scenario.swarmCursor + 1;
    const done = swarmCursor === agents.length;
    const next: Scenario = { ...scenario, executions: [...scenario.executions, execution].slice(-60), swarmCursor, swarmStatus: done ? "Complete" : "Running" };
    set({ scenario: done ? addAlert(next, newAlert("Approval required", "Demonstration swarm completed", "Review routing decisions and pending relief orders in the Swarm Centre.", "Medium")) : next, ...(done ? { toast: "Demonstration workflow complete" } : {}) });
  },
  resetSwarm: () => set(state => ({ scenario: { ...state.scenario, executions: seedExecutions, swarmStatus: "Ready", swarmCursor: 0, conflictResolved: false }, toast: "Demonstration workflow reset" })),
  resolveConflict: () => set(state => ({ scenario: { ...state.scenario, conflictResolved: true }, toast: "Routing conflict marked reviewed" })),
  }));
}
