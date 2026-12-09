import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { resources } from "@/data/scenario";
import { requestLevels, reserveStatuses, stockLevels } from "@/lib/operations";
import { routeSegments } from "@/lib/routing";
import type { Scenario } from "@/types/operations";
import { migrate } from "./migrations";
import { seedScenario } from "./seed";

type Entity = { id: string };
type Result = { ok: true; message: string; id?: string } | { ok: false; message: string };
type Mutation = { scenario: Scenario; result: Result; payload?: unknown };
type TableName = "incidents" | "regions" | "camps" | "resources" | "requests" | "request_items" | "suppliers" | "inventory" | "vehicles" |
  "routes" | "route_segments" | "restrictions" | "workflow_runs" | "orders" | "order_items" | "events" | "alerts" | "agent_executions";
export type Snapshot = { scenario: Scenario; revision: number };
type Receipt = { result: Result; payload?: unknown; replayed?: boolean };
type Metadata = Omit<Scenario, "incidents" | "regions" | "camps" | "requests" | "suppliers" | "vehicles" | "routes" | "restrictions" | "orders" | "events" | "alerts" | "executions" | "workflows">;

export class ScenarioRepository {
  private readonly db: DatabaseSync;
  constructor(file: string) {
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;");
    migrate(this.db);
    this.transaction("IMMEDIATE", () => {
      if (!this.revision()) this.write(seedScenario(), 1);
    });
  }

  close() { this.db.close(); }

  private transaction<T>(mode: "DEFERRED" | "IMMEDIATE", callback: () => T): T {
    this.db.exec(`BEGIN ${mode}`);
    try {
      const result = callback();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  private revision() {
    return Number(this.db.prepare("SELECT revision FROM scenarios WHERE id = 1").get()?.revision ?? 0);
  }

  private readRows<T extends Entity>(table: TableName, ordered = false): T[] {
    return this.db.prepare(`SELECT body FROM ${table}${ordered ? " ORDER BY time DESC, rowid DESC" : " ORDER BY rowid"}`).all()
      .map(row => JSON.parse(String(row.body)) as T);
  }

  private grouped<T>(table: "inventory" | "request_items" | "order_items", foreignKey: "supplier_id" | "request_id" | "order_id") {
    const groups = new Map<string, T[]>();
    for (const row of this.db.prepare(`SELECT ${foreignKey} AS parent, json_remove(body, '$.id', '$.parent', '$.levels', '$.reserved') AS body FROM ${table} ORDER BY rowid`).all()) {
      const parent = String(row.parent);
      if (!groups.has(parent)) groups.set(parent, []);
      groups.get(parent)!.push(JSON.parse(String(row.body)) as T);
    }
    return groups;
  }

  private read(): Snapshot {
    const row = this.db.prepare("SELECT revision, body FROM scenarios WHERE id = 1").get()!;
    const metadata = JSON.parse(String(row.body)) as Metadata;
    const inventory = this.grouped<Scenario["suppliers"][number]["inventory"][number]>("inventory", "supplier_id");
    const requestItems = this.grouped<Scenario["requests"][number]["items"][number]>("request_items", "request_id");
    const orderItems = this.grouped<Scenario["orders"][number]["items"][number]>("order_items", "order_id");
    const scenario: Scenario = {
      ...metadata,
      incidents: this.readRows("incidents"), regions: this.readRows("regions"), camps: this.readRows("camps"),
      requests: this.readRows<Scenario["requests"][number]>("requests").map(request => ({ ...request, items: requestItems.get(request.id) ?? [] })),
      suppliers: this.readRows<Scenario["suppliers"][number]>("suppliers").map(supplier => ({ ...supplier, inventory: inventory.get(supplier.id) ?? [] })),
      vehicles: this.readRows("vehicles"), routes: this.readRows("routes"), restrictions: this.readRows("restrictions"),
      orders: this.readRows<Scenario["orders"][number]>("orders").map(order => ({ ...order, items: orderItems.get(order.id) ?? [] }))
        .sort((a, b) => (b.created ?? "").localeCompare(a.created ?? "") || a.id.localeCompare(b.id)),
      events: this.readRows("events", true), alerts: this.readRows("alerts", true),
      executions: this.readRows("agent_executions"), workflows: this.readRows("workflow_runs"),
    };
    return { scenario, revision: Number(row.revision) };
  }

  snapshot(atRevision?: number): Snapshot | undefined {
    return this.transaction("DEFERRED", () => atRevision === this.revision() ? undefined : this.read());
  }

  mutate(receipt: { id: string; signature: string; revision?: number }, operation: (previous: Scenario) => Mutation): Snapshot & Receipt {
    return this.transaction("IMMEDIATE", () => {
      const stored = this.db.prepare("SELECT signature, result FROM mutation_receipts WHERE id = ?").get(receipt.id);
      const current = this.read();
      if (stored) {
        if (stored.signature !== receipt.signature) return { ...current, result: { ok: false, message: "Mutation key was already used for a different action." } };
        return { ...current, ...(JSON.parse(String(stored.result)) as Receipt), replayed: true };
      }
      if (receipt.revision !== undefined && receipt.revision !== current.revision) {
        return { ...current, result: { ok: false, message: "Scenario changed. Review the latest records and retry." } };
      }
      const next = operation(current.scenario);
      if (!next.result.ok) return { ...current, result: next.result };
      const result: Receipt = { result: next.result, payload: next.payload };
      if (next.scenario !== current.scenario) this.write(next.scenario, current.revision + 1);
      this.db.prepare("INSERT INTO mutation_receipts(id, signature, result, time) VALUES (?, ?, ?, ?)")
        .run(receipt.id, receipt.signature, JSON.stringify(result), new Date().toISOString());
      this.db.prepare("DELETE FROM mutation_receipts WHERE time < ?").run(new Date(Date.now() - 86_400_000 * 7).toISOString());
      return { ...(next.scenario !== current.scenario ? this.read() : current), ...result };
    });
  }

  private sync<T extends Entity>(table: TableName, rows: T[], specs: Record<string, (row: T) => SQLInputValue> = {}) {
    const columns = ["id", "body", ...Object.keys(specs)];
    const existing = new Map(this.db.prepare(`SELECT ${columns.join(",")} FROM ${table}`).all().map(row => [String(row.id), row]));
    const allIds = new Set(rows.map(row => row.id));
    const drop = this.db.prepare(`DELETE FROM ${table} WHERE id = ?`);
    for (const id of existing.keys()) if (!allIds.has(id)) drop.run(id);
    const upsert = this.db.prepare(`INSERT INTO ${table} (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})
      ON CONFLICT(id) DO UPDATE SET ${columns.slice(1).map(column => `${column}=excluded.${column}`).join(",")}`);
    for (const row of rows) {
      const values = [row.id, JSON.stringify(row), ...Object.values(specs).map(value => value(row))];
      const previous = existing.get(row.id);
      if (!previous || columns.some((column, index) => previous[column] !== values[index])) upsert.run(...values);
    }
  }

  private write(scenario: Scenario, revision: number) {
    const { incidents, regions, camps, requests, suppliers, vehicles, routes, restrictions, orders, events, alerts, executions, workflows, ...metadata } = scenario;
    this.db.prepare("INSERT INTO scenarios VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, body=excluded.body")
      .run(revision, JSON.stringify(metadata));
    this.sync("incidents", incidents);
    this.sync("regions", regions);
    const incidentRegions = this.db.prepare("SELECT incident_id, region_id FROM incident_regions ORDER BY incident_id, region_id").all();
    const links = incidents.flatMap(incident => incident.regionIds.map(regionId => ({ incident_id: incident.id, region_id: regionId })))
      .sort((a, b) => a.incident_id.localeCompare(b.incident_id) || a.region_id.localeCompare(b.region_id));
    if (JSON.stringify(links) !== JSON.stringify(incidentRegions)) {
      this.db.exec("DELETE FROM incident_regions");
      const insert = this.db.prepare("INSERT INTO incident_regions VALUES (?,?)");
      links.forEach(link => insert.run(link.incident_id, link.region_id));
    }
    this.sync("camps", camps, { region_id: row => row.regionId, incident_id: row => row.incidentId ?? null });
    this.sync("resources", resources);
    this.sync("requests", requests.map(request => ({ ...request, items: undefined })), { incident_id: row => row.incidentId, camp_id: row => row.campId });
    this.sync("request_items", requests.flatMap(request => request.items.map(item => ({
      ...item, id: `${request.id}/${item.resource}`, parent: request.id, levels: requestLevels(scenario, request.id, item.resource),
    }))), { request_id: row => row.parent, resource_id: row => row.resource, required: row => row.quantity, allocated: row => row.levels.reserved, delivered: row => row.levels.delivered });
    this.sync("suppliers", suppliers.map(supplier => ({ ...supplier, inventory: undefined })));
    this.sync("inventory", suppliers.flatMap(supplier => supplier.inventory.map(item => ({
      ...item, id: `${supplier.id}/${item.resource}`, parent: supplier.id, reserved: stockLevels(scenario, supplier.id, item.resource).reserved,
    }))), { supplier_id: row => row.parent, resource_id: row => row.resource, total: row => row.total, reserved: row => row.reserved });
    this.sync("vehicles", vehicles, { capacity: row => row.capacity });
    this.sync("routes", routes, { supplier_id: row => row.supplierId, camp_id: row => row.campId, vehicle_id: row => row.vehicleId ?? null });
    this.sync("route_segments", routes.flatMap(route => (route.segments ?? routeSegments(route.path)).map((segment, index) => ({
      id: `${route.id}/${index}`, routeId: route.id, segment,
    }))), { route_id: row => row.routeId, segment_id: row => row.segment });
    this.sync("restrictions", restrictions);
    this.sync("workflow_runs", workflows ?? [], { incident_id: row => row.incidentId });
    this.sync("orders", orders.map(order => ({ ...order, items: undefined })).sort((a, b) => Number(reserveStatuses.includes(a.status)) - Number(reserveStatuses.includes(b.status))),
      { request_id: row => row.requestId, supplier_id: row => row.supplierId, vehicle_id: row => row.vehicleId ?? null,
        route_id: row => row.routeId ?? null, workflow_id: row => row.workflowId ?? null, active: row => Number(reserveStatuses.includes(row.status)) });
    this.sync("order_items", orders.flatMap(order => order.items.map(item => ({ ...item, id: `${order.id}/${item.resource}`, parent: order.id }))),
      { order_id: row => row.parent, resource_id: row => row.resource, quantity: row => row.quantity });
    this.sync("events", events, { entity_id: row => row.entityId ?? null, time: row => row.time });
    this.sync("alerts", alerts, { read: row => Number(row.read), time: row => row.time });
    this.sync("agent_executions", executions, { agent_id: row => row.agentId, workflow_id: row => row.workflowId ?? null });
  }
}

let repository: ScenarioRepository | undefined;
export function getRepository() {
  const defaultPath = process.env.VERCEL ? join(tmpdir(), "saarthi-safereach.sqlite") : ".reliefswarm/safereach.sqlite";
  const file = resolve(/* turbopackIgnore: true */ process.env.RELIEFSWARM_DB_PATH || defaultPath);
  return repository ??= new ScenarioRepository(file);
}
