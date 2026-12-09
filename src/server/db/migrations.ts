import type { DatabaseSync } from "node:sqlite";

const initialSchema = `
CREATE TABLE scenarios (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  revision INTEGER NOT NULL CHECK(revision > 0),
  body TEXT NOT NULL CHECK(json_valid(body))
) STRICT;
CREATE TABLE incidents (id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body))) STRICT;
CREATE TABLE regions (id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body))) STRICT;
CREATE TABLE incident_regions (
  incident_id TEXT NOT NULL REFERENCES incidents(id) DEFERRABLE INITIALLY DEFERRED,
  region_id TEXT NOT NULL REFERENCES regions(id) DEFERRABLE INITIALLY DEFERRED,
  PRIMARY KEY (incident_id, region_id)
) STRICT;
CREATE INDEX incident_regions_region ON incident_regions(region_id);
CREATE TABLE camps (
  id TEXT PRIMARY KEY,
  region_id TEXT NOT NULL REFERENCES regions(id) DEFERRABLE INITIALLY DEFERRED,
  incident_id TEXT REFERENCES incidents(id) DEFERRABLE INITIALLY DEFERRED,
  body TEXT NOT NULL CHECK(json_valid(body))
) STRICT;
CREATE TABLE resources (id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body))) STRICT;
CREATE TABLE requests (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id) DEFERRABLE INITIALLY DEFERRED,
  camp_id TEXT NOT NULL REFERENCES camps(id) DEFERRABLE INITIALLY DEFERRED,
  body TEXT NOT NULL CHECK(json_valid(body))
) STRICT;
CREATE INDEX requests_incident ON requests(incident_id);
CREATE INDEX requests_camp ON requests(camp_id);
CREATE TABLE request_items (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES requests(id) DEFERRABLE INITIALLY DEFERRED,
  resource_id TEXT NOT NULL REFERENCES resources(id),
  required INTEGER NOT NULL CHECK(required > 0),
  allocated INTEGER NOT NULL CHECK(allocated >= 0),
  delivered INTEGER NOT NULL CHECK(delivered >= 0 AND allocated + delivered <= required),
  body TEXT NOT NULL CHECK(json_valid(body)),
  UNIQUE (request_id, resource_id)
) STRICT;
CREATE TABLE suppliers (id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body))) STRICT;
CREATE TABLE inventory (
  id TEXT PRIMARY KEY,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id) DEFERRABLE INITIALLY DEFERRED,
  resource_id TEXT NOT NULL REFERENCES resources(id),
  total INTEGER NOT NULL CHECK(total >= 0),
  reserved INTEGER NOT NULL CHECK(reserved >= 0 AND reserved <= total),
  body TEXT NOT NULL CHECK(json_valid(body)),
  UNIQUE(supplier_id, resource_id)
) STRICT;
CREATE TABLE vehicles (
  id TEXT PRIMARY KEY,
  capacity INTEGER NOT NULL CHECK(capacity > 0),
  body TEXT NOT NULL CHECK(json_valid(body))
) STRICT;
CREATE TABLE routes (
  id TEXT PRIMARY KEY,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id) DEFERRABLE INITIALLY DEFERRED,
  camp_id TEXT NOT NULL REFERENCES camps(id) DEFERRABLE INITIALLY DEFERRED,
  vehicle_id TEXT REFERENCES vehicles(id) DEFERRABLE INITIALLY DEFERRED,
  body TEXT NOT NULL CHECK(json_valid(body))
) STRICT;
CREATE INDEX routes_pair ON routes(supplier_id, camp_id);
CREATE TABLE route_segments (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES routes(id) DEFERRABLE INITIALLY DEFERRED,
  segment_id TEXT NOT NULL,
  body TEXT NOT NULL CHECK(json_valid(body))
) STRICT;
CREATE INDEX route_segments_segment ON route_segments(segment_id);
CREATE TABLE restrictions (id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body))) STRICT;
CREATE TABLE workflow_runs (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id) DEFERRABLE INITIALLY DEFERRED,
  body TEXT NOT NULL CHECK(json_valid(body))
) STRICT;
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES requests(id) DEFERRABLE INITIALLY DEFERRED,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id) DEFERRABLE INITIALLY DEFERRED,
  vehicle_id TEXT REFERENCES vehicles(id) DEFERRABLE INITIALLY DEFERRED,
  route_id TEXT REFERENCES routes(id) DEFERRABLE INITIALLY DEFERRED,
  workflow_id TEXT REFERENCES workflow_runs(id) DEFERRABLE INITIALLY DEFERRED,
  active INTEGER NOT NULL CHECK(active IN (0, 1)),
  body TEXT NOT NULL CHECK(json_valid(body))
) STRICT;
CREATE INDEX orders_request ON orders(request_id);
CREATE INDEX orders_supplier ON orders(supplier_id);
CREATE INDEX orders_route ON orders(route_id);
CREATE UNIQUE INDEX one_active_order_per_vehicle ON orders(vehicle_id) WHERE active = 1 AND vehicle_id IS NOT NULL;
CREATE TABLE order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) DEFERRABLE INITIALLY DEFERRED,
  resource_id TEXT NOT NULL REFERENCES resources(id),
  quantity INTEGER NOT NULL CHECK(quantity > 0),
  body TEXT NOT NULL CHECK(json_valid(body)),
  UNIQUE(order_id, resource_id)
) STRICT;
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  entity_id TEXT,
  time TEXT NOT NULL,
  body TEXT NOT NULL CHECK(json_valid(body))
) STRICT;
CREATE INDEX events_entity_time ON events(entity_id, time DESC);
CREATE TABLE alerts (
  id TEXT PRIMARY KEY,
  read INTEGER NOT NULL CHECK(read IN (0, 1)),
  time TEXT NOT NULL,
  body TEXT NOT NULL CHECK(json_valid(body))
) STRICT;
CREATE INDEX alerts_read_time ON alerts(read, time DESC);
CREATE TABLE agent_executions (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  workflow_id TEXT REFERENCES workflow_runs(id) DEFERRABLE INITIALLY DEFERRED,
  body TEXT NOT NULL CHECK(json_valid(body))
) STRICT;
CREATE TABLE mutation_receipts (
  id TEXT PRIMARY KEY, signature TEXT NOT NULL, result TEXT NOT NULL CHECK(json_valid(result)), time TEXT NOT NULL
) STRICT;
CREATE INDEX receipt_time ON mutation_receipts(time);
`;

export function migrate(db: DatabaseSync) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const version = Number(db.prepare("PRAGMA user_version").get()?.user_version);
    if (version === 0) db.exec(initialSchema + "PRAGMA user_version = 1;");
    if (version > 1) throw new Error("This database uses a newer schema.");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
