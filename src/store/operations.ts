"use client";

import { create } from "zustand";
import { createScenario, operationId } from "@/data/scenario";
import { mutationResponse, snapshotSchema, type OperationalCommand } from "@/lib/api-contract";
import type { Coordinates, OrderStatus, Preferences, Scenario, SimulationEvent } from "@/types/operations";

type Result = { ok: true; message: string; id?: string } | { ok: false; message: string };
type Value<K> = Extract<OperationalCommand, { action: K }> extends { value: infer T } ? T : never;
const defaults: Preferences = { operationId, compact: false, notifications: true };
const preferenceKey = "reliefswarm-preferences-v2";
const failed = (message: string): Result => ({ ok: false, message });

interface OperationsStore {
  scenario: Scenario;
  preferences: Preferences;
  hydrated: boolean;
  revision: number;
  scope?: string;
  connectionError: string;
  toast: string;
  notify: (message: string) => void;
  sync: () => Promise<void>;
  saveIncident: (value: Value<"saveIncident">, id?: string) => Promise<Result>;
  saveRegion: (value: Value<"saveRegion">, id?: string) => Promise<Result>;
  saveCamp: (value: Value<"saveCamp">, id?: string) => Promise<Result>;
  saveRequest: (value: Value<"saveRequest">, id?: string) => Promise<Result>;
  saveSupplier: (value: Value<"saveSupplier">, id?: string) => Promise<Result>;
  saveInventory: (id: string, value: Value<"saveInventory">) => Promise<Result>;
  saveVehicle: (value: Value<"saveVehicle">, id?: string) => Promise<Result>;
  createOrder: (value: Value<"createOrder">, id?: string) => Promise<Result>;
  changeOrder: (id: string, status: OrderStatus, vehicleId?: string, routeId?: string, acknowledgeReview?: boolean) => Promise<Result>;
  markRead: (id?: string) => Promise<Result>;
  runSimulation: (event: SimulationEvent) => Promise<Result>;
  planRoutes: (supplierId: string, campId: string) => Promise<Result>;
  tracking: (control: "start" | "pause" | "reset" | "speed", speed?: number) => Promise<Result>;
  reportTelemetry: (vehicleId: string, location: Coordinates, area?: string, note?: string) => Promise<Result>;
  runCoordination: (incidentId?: string, requestId?: string) => Promise<Result>;
  runSwarm: (incidentId?: string) => Promise<Result>;
  cancelSwarm: (id: string) => Promise<Result>;
  pauseSwarm: () => Promise<Result>;
  tickSwarm: () => Promise<Result>;
  resetSwarm: () => Promise<Result>;
  resolveConflict: () => Promise<Result>;
  updatePreferences: (value: Partial<Preferences>) => void;
  resetScenario: () => Promise<Result>;
}

let refreshing: Promise<void> | undefined;
let ticking: Promise<Result> | undefined;
function browserPreferences(): Preferences {
  try {
    const stored = JSON.parse(localStorage.getItem(preferenceKey) ?? "null") as Partial<Preferences> | null;
    return {
      operationId: typeof stored?.operationId === "string" ? stored.operationId : defaults.operationId,
      compact: typeof stored?.compact === "boolean" ? stored.compact : defaults.compact,
      notifications: typeof stored?.notifications === "boolean" ? stored.notifications : defaults.notifications,
    };
  } catch { return defaults; }
}

export const useOperations = create<OperationsStore>((set, get) => {
  function apply(snapshot: { scenario: Scenario; revision: number; scope?: string }) {
    if (snapshot.scope === get().scope && snapshot.revision < get().revision) return;
    const preferences = get().hydrated ? get().preferences : browserPreferences();
    const selected = snapshot.scenario.incidents.some(incident => incident.id === preferences.operationId);
    set({ ...snapshot, scope: snapshot.scope, preferences: selected ? preferences : { ...preferences, operationId }, hydrated: true, connectionError: "" });
  }
  async function send(command: OperationalCommand, notify = true) {
    const receipt = crypto.randomUUID();
    const protectsEdits = "id" in command && !!command.id && ["saveIncident", "saveRegion", "saveCamp", "saveRequest", "saveSupplier", "saveInventory", "saveVehicle", "createOrder"].includes(command.action);
    const revision = get().revision;
    const request = () => fetch("/api/operations", { method: "POST", headers: {
      "Content-Type": "application/json", "Idempotency-Key": receipt,
      ...(protectsEdits && revision ? { "If-Match": `"scenario-${revision}"` } : {}),
    }, body: JSON.stringify(command) });
    try {
      const response = await request().catch(() => request());
      const body = await response.json();
      const parsed = mutationResponse.safeParse(body);
      if (!parsed.success) {
        const result = failed(body.error?.issues?.[0]?.message ?? body.error?.message ?? "The database could not complete the command.");
        if (notify) set({ toast: result.message });
        return result;
      }
      apply(parsed.data);
      if (notify && parsed.data.result.message) set({ toast: parsed.data.result.message });
      return parsed.data.result;
    } catch {
      const result = failed("Could not reach the shared database. Reconnect and verify the record before retrying.");
      if (notify) set({ toast: result.message });
      return result;
    }
  }
  return {
    scenario: createScenario(), revision: 0, preferences: defaults, hydrated: false, connectionError: "", toast: "",
    notify: toast => set({ toast }),
    sync: () => refreshing ??= (async () => {
      try {
        const { revision, scope } = get();
        const response = await fetch("/api/operations", { cache: "no-store", headers: revision ? { "If-None-Match": `"scenario-${revision}${scope ? `-${scope}` : ""}"` } : {} });
        if (response.status === 304) { set({ connectionError: "" }); return; }
        if (!response.ok) throw new Error("Shared data unavailable");
        apply(snapshotSchema.parse(await response.json()));
      } catch { set({ connectionError: "Shared data is unavailable. Reconnecting…" }); }
      finally { refreshing = undefined; }
    })(),
    saveIncident: (value, id) => send({ action: "saveIncident", value, id }),
    saveRegion: (value, id) => send({ action: "saveRegion", value, id }),
    saveCamp: (value, id) => send({ action: "saveCamp", value, id }),
    saveRequest: (value, id) => send({ action: "saveRequest", value, id }),
    saveSupplier: (value, id) => send({ action: "saveSupplier", value, id }),
    saveInventory: (id, value) => send({ action: "saveInventory", id, value }),
    saveVehicle: (value, id) => send({ action: "saveVehicle", value, id }),
    createOrder: (value, id) => send({ action: "createOrder", value, id }),
    changeOrder: (id, status, vehicleId, routeId, acknowledgeReview) => send({ action: "changeOrder", id, status, vehicleId, routeId, acknowledgeReview }),
    markRead: id => send({ action: "markRead", id }, false),
    runSimulation: event => send({ action: "runSimulation", event, incidentId: get().preferences.operationId }),
    planRoutes: (supplierId, campId) => send({ action: "planRoutes", supplierId, campId }),
    tracking: (control, speed) => send({ action: "tracking", control, speed }),
    reportTelemetry: (vehicleId, location, area, note) => send({ action: "reportTelemetry", vehicleId, location, area, note }),
    runCoordination: (incidentId = get().preferences.operationId, requestId) => send({ action: "runCoordination", incidentId, requestId }),
    runSwarm: (incidentId = get().preferences.operationId) => send({ action: "runSwarm", incidentId }),
    cancelSwarm: id => send({ action: "cancelSwarm", id }),
    pauseSwarm: () => send({ action: "pauseSwarm" }),
    tickSwarm: () => ticking ??= send({ action: "tickSwarm", incidentId: get().preferences.operationId }, false).finally(() => { ticking = undefined; }),
    resetSwarm: () => send({ action: "resetSwarm" }),
    resolveConflict: () => send({ action: "resolveConflict" }),
    updatePreferences: value => {
      const preferences = { ...get().preferences, ...value };
      set({ preferences });
      try { localStorage.setItem(preferenceKey, JSON.stringify(preferences)); } catch { /* The preference remains available for this tab. */ }
    },
    resetScenario: async () => {
      const result = await send({ action: "resetScenario" });
      if (result.ok) get().updatePreferences(defaults);
      return result;
    },
  };
});
