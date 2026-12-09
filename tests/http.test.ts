import assert from "node:assert/strict";
import { test } from "node:test";
import { commandSchema } from "@/lib/api-contract";
import { createRateLimit, publicDemo, readJson, RequestError, requireSameOrigin, validEntityId } from "@/server/http";
import { remoteStoreConfig, RemoteSessionStore } from "@/server/db/remote-store";
import { ScenarioRepository } from "@/server/db/repository";
import { execute } from "@/server/services/execute";
import { executeSwarm, manualTrigger, queueSwarm } from "@/server/services/swarm";

const request = (body: string, type = "application/json") => new Request("http://127.0.0.1:8080/api/operations", {
  method: "POST", headers: { "Content-Type": type }, body,
});
const status = (expected: number) => (error: unknown) => error instanceof RequestError && error.status === expected;

test("JSON input rejects oversized bodies, invalid MIME, and malformed content", async () => {
  assert.deepEqual(await readJson(request('{"action":"resetScenario"}')), { action: "resetScenario" });
  await assert.rejects(readJson(request(JSON.stringify({ value: "x".repeat(80) })), 32), status(413));
  await assert.rejects(readJson(request("{invalid}")), status(400));
  await assert.rejects(readJson(request("{}", "text/plain")), status(415));
});

test("origin checks permit Cloud Run TLS termination and require browser same-origin requests", () => {
  const cloud = new Request("http://localhost:8080/api/operations", { headers: {
    host: "reliefswarm.example.run.app", origin: "https://reliefswarm.example.run.app", "sec-fetch-site": "same-origin",
  } });
  assert.doesNotThrow(() => requireSameOrigin(cloud));
  const foreign = new Request("http://localhost:8080/api/operations", { headers: {
    host: "reliefswarm.example.run.app", origin: "https://other.example.run.app", "sec-fetch-site": "cross-site",
  } });
  assert.throws(() => requireSameOrigin(foreign), status(403));
});

test("entity and quantity validation and request budget boundaries are deterministic", () => {
  assert.ok(validEntityId("REL-001"));
  assert.equal(validEntityId("../other-session"), false);
  assert.equal(commandSchema.safeParse({ action: "changeOrder", id: "../REL-001", status: "Dispatched" }).success, false);
  assert.equal(commandSchema.safeParse({ action: "saveInventory", id: "SUP-01", value: { resource: "water", total: 1_000_001 } }).success, false);
  const spend = createRateLimit(1000, 2);
  assert.equal(spend("a", 0), true);
  assert.equal(spend("a", 1), true);
  assert.equal(spend("a", 2), false);
  assert.equal(spend("b", 2), true);
  assert.equal(spend("a", 1000), true);
});

test("incident creation persists its relationships and alert, while a corrupt region update leaves the last revision intact", () => {
  const repository = new ScenarioRepository(":memory:");
  try {
    const value = { ...repository.snapshot()!.scenario.incidents[0], name: "Exercise incident test", regionIds: ["REG-01"] };
    const create = repository.mutate({ id: crypto.randomUUID(), signature: "create incident" }, scenario =>
      execute(scenario, { action: "saveIncident", value }));
    assert.ok(create.result.ok && create.result.id);
    const id = create.result.id;
    assert.ok(create.scenario.alerts.some(alert => alert.entityId === id));
    const failed = repository.mutate({ id: crypto.randomUUID(), signature: "invalid update" }, scenario =>
      execute(scenario, { action: "saveIncident", id, value: { ...value, regionIds: ["REG-MISSING"] } }));
    assert.equal(failed.result.ok, false);
    assert.equal(failed.revision, create.revision);
    const update = repository.mutate({ id: crypto.randomUUID(), signature: "update incident" }, scenario =>
      execute(scenario, { action: "saveIncident", id, value: { ...value, status: "Monitoring" } }));
    assert.ok(update.result.ok);
    assert.equal(repository.snapshot()!.scenario.incidents.find(row => row.id === id)?.status, "Monitoring");
  } finally { repository.close(); }
});

test("publicDemo flag detects demo and Cloud Run environments and isolated repositories stay independent", () => {
  const prevDemo = process.env.PUBLIC_DEMO;
  const prevService = process.env.K_SERVICE;
  try {
    delete process.env.PUBLIC_DEMO;
    delete process.env.K_SERVICE;
    assert.equal(publicDemo(), false);
    process.env.PUBLIC_DEMO = "1";
    assert.equal(publicDemo(), true);
    delete process.env.PUBLIC_DEMO;
    process.env.K_SERVICE = "reliefswarm";
    assert.equal(publicDemo(), true);
  } finally {
    if (prevDemo === undefined) delete process.env.PUBLIC_DEMO; else process.env.PUBLIC_DEMO = prevDemo;
    if (prevService === undefined) delete process.env.K_SERVICE; else process.env.K_SERVICE = prevService;
  }

  const sessionA = new ScenarioRepository(":memory:");
  const sessionB = new ScenarioRepository(":memory:");
  try {
    const mutatedA = sessionA.mutate({ id: crypto.randomUUID(), signature: "session-a-req" }, scenario =>
      execute(scenario, { action: "saveRequest", value: { incidentId: "INC-2401", campId: "CAMP-01", priority: "Critical", items: [{ resource: "water", quantity: 100 }] } }));
    assert.ok(mutatedA.result.ok);
    assert.equal(sessionA.snapshot()!.scenario.requests.length, 21);
    assert.equal(sessionB.snapshot()!.scenario.requests.length, 20);
  } finally {
    sessionA.close();
    sessionB.close();
  }
});

test("RemoteSessionStore persists across serverless instances, handles CAS contention, and supports 7-stage swarm", async () => {
  assert.equal(remoteStoreConfig({}), undefined);
  assert.deepEqual(remoteStoreConfig({ SUPABASE_URL: "https://db.example.supabase.co/", SUPABASE_SERVICE_ROLE_KEY: "srv" }), {
    kind: "supabase", url: "https://db.example.supabase.co", key: "srv",
  });
  assert.deepEqual(remoteStoreConfig({ KV_REST_API_URL: "https://kv.example.upstash.io", KV_REST_API_TOKEN: "tok" }), {
    kind: "redis", url: "https://kv.example.upstash.io", token: "tok",
  });

  // In-memory mock PostgREST table simulating shared Supabase database across separate Vercel microVMs
  const table = new Map<string, { revision: number; scenario: unknown; receipts: Record<string, unknown>; updated_at: string }>();
  let simulatedContention = true;
  const mockFetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const sessionEq = url.searchParams.get("session_id")?.replace(/^eq\./, "");
    const revisionEq = url.searchParams.get("revision")?.replace(/^eq\./, "");
    if (method === "GET" && sessionEq) {
      const row = table.get(sessionEq);
      if (url.searchParams.get("select") === "session_id") return Response.json(row ? [{ session_id: sessionEq }] : []);
      return Response.json(row ? [row] : []);
    }
    if (method === "POST") {
      const body = JSON.parse(String(init?.body)) as { session_id: string; revision: number; scenario: unknown; receipts: Record<string, unknown>; updated_at: string };
      if (!table.has(body.session_id)) table.set(body.session_id, { revision: body.revision, scenario: body.scenario, receipts: body.receipts, updated_at: body.updated_at });
      return Response.json([table.get(body.session_id)]);
    }
    if (method === "PATCH" && sessionEq && revisionEq) {
      const row = table.get(sessionEq);
      if (simulatedContention) {
        // Simulate a concurrent instance bumping revision before this PATCH landed
        simulatedContention = false;
        if (row) table.set(sessionEq, { ...row, revision: row.revision + 1 });
        return Response.json([]);
      }
      if (!row || String(row.revision) !== revisionEq) return Response.json([]);
      const patch = JSON.parse(String(init?.body)) as { revision: number; scenario: unknown; receipts: Record<string, unknown>; updated_at: string };
      const updated = { revision: patch.revision, scenario: patch.scenario, receipts: patch.receipts, updated_at: patch.updated_at };
      table.set(sessionEq, updated);
      return Response.json([updated]);
    }
    return new Response("Not found", { status: 404 });
  };

  const backend = { kind: "supabase" as const, url: "https://db.example.supabase.co", key: "srv" };
  const instanceA = new RemoteSessionStore(backend, "sess-1", mockFetch);
  const instanceB = new RemoteSessionStore(backend, "sess-1", mockFetch);
  const otherSession = new RemoteSessionStore(backend, "sess-2", mockFetch);

  assert.equal(await instanceA.exists(), false);
  const snapA = await instanceA.snapshot();
  assert.ok(snapA && snapA.revision === 1);
  assert.equal(await instanceB.exists(), true);
  assert.equal(await instanceB.snapshot(1), undefined);

  // Trigger CAS retry once on instanceB and confirm instanceA reads updated workflow state cleanly
  const queued = await instanceB.mutate({ id: "rec-1", signature: "manual" }, scenario => queueSwarm(scenario, manualTrigger()));
  assert.ok(queued.result.ok && queued.result.id);
  const wfId = queued.result.id;

  // Replay exact receipt idempotently
  const replay = await instanceA.mutate({ id: "rec-1", signature: "manual" }, scenario => queueSwarm(scenario, manualTrigger()));
  assert.equal(replay.replayed, true);
  assert.equal(replay.revision, queued.revision);

  // Run complete 7-stage swarm asynchronously on instanceA, then verify instanceB and session isolation
  await executeSwarm(instanceA, wfId, async () => JSON.stringify({
    summary: "Shared store stage grounded", evidenceIds: ["INC-2401"], uncertainty: "Scenario data", holdProposals: [],
  }));
  const finalB = await instanceB.snapshot();
  assert.equal(finalB?.scenario.workflows?.find(entry => entry.id === wfId)?.status, "Awaiting approval");
  assert.equal(finalB?.scenario.workflows?.find(entry => entry.id === wfId)?.source, "gemini");
  assert.equal((await otherSession.snapshot())?.scenario.workflows?.length ?? 0, 0);
});
