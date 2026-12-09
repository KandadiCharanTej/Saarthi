import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { operationId } from "@/data/scenario";
import { optimise } from "@/lib/planning";
import { ScenarioRepository } from "@/server/db/repository";
import { execute } from "@/server/services/execute";
import { geminiConfig, recommend } from "@/server/services/gemini";
import { executeSwarm, manualTrigger, queueSwarm, triggerFor } from "@/server/services/swarm";
import { agentInput, validateProposals } from "@/server/services/swarm-agents";

test("Gemini configuration, bounded timeouts, retry, and structured validation", async () => {
  assert.equal(geminiConfig({}).key, undefined);
  assert.equal(geminiConfig({ GEMINI_MODEL: "configured" }).model, "configured");
  await assert.rejects(recommend(async () => "{\"unknown\":true}", "", {}, 100), /schema/);
  await assert.rejects(recommend(() => new Promise(() => {}), "", {}, 20), /timed out/);
  let attempts = 0;
  const result = await recommend(async () => {
    if (++attempts === 1) throw Object.assign(new Error(), { status: 429 });
    return JSON.stringify({ summary: "Grounded review", evidenceIds: ["INC-2401"], uncertainty: "Simulated", holdProposals: [] });
  }, "", {}, 200);
  assert.equal(attempts, 2);
  assert.equal(result.summary, "Grounded review");
});

test("seven specialists pass validated handovers; mocked Gemini holds only a known proposal", async () => {
  const repository = new ScenarioRepository(":memory:");
  try {
    const queued = repository.mutate({ id: randomUUID(), signature: "manual" }, scenario => queueSwarm(scenario, manualTrigger()));
    assert.ok(queued.result.ok && queued.result.id);
    const id = queued.result.id;
    let calls = 0;
    await executeSwarm(repository, id, async (instruction, input) => {
      const { revision, handover } = input as { revision: number; handover: unknown[] };
      assert.ok(revision > 1);
      if (calls) assert.ok(handover.length > 0);
      calls++;
      return JSON.stringify({ summary: "Exercise reviewed", evidenceIds: [operationId], uncertainty: "Scenario data",
        holdProposals: instruction.startsWith("Logistics") ? ["proposal-1"] : [] });
    });
    const final = repository.snapshot()!.scenario;
    const workflow = final.workflows?.find(entry => entry.id === id);
    assert.equal(calls, 7);
    assert.equal(workflow?.source, "gemini");
    assert.ok(workflow?.messages?.every(message => message.processed && message.workflowId === id));
    assert.equal(workflow?.messages?.length, 7);
    assert.ok(workflow?.conflicts?.some(conflict => conflict.includes("held for operator review")));
    assert.equal(final.executions.filter(entry => entry.workflowId === id).length, 8);
    assert.ok(final.orders.filter(order => order.workflowId === id).every(order => order.status === "Pending approval" && !order.stockIssued));
    const flagged = final.orders.find(order => order.workflowId === id && order.reviewNote);
    assert.ok(flagged);
    assert.equal(execute(final, { action: "changeOrder", id: flagged.id, status: "Approved" }).result.ok, false);
    assert.equal(execute(final, { action: "changeOrder", id: flagged.id, status: "Approved", acknowledgeReview: true }).result.ok, true);
    await executeSwarm(repository, id, async () => { throw new Error("Duplicate execution"); });
    assert.equal(repository.snapshot()!.scenario.orders.length, final.orders.length);
  } finally { repository.close(); }
});

test("invalid AI evidence falls back and an operational blockage deduplicates targeted replanning", async () => {
  const repository = new ScenarioRepository(":memory:");
  try {
    const queued = repository.mutate({ id: randomUUID(), signature: "manual" }, scenario => queueSwarm(scenario, manualTrigger()));
    assert.ok(queued.result.ok && queued.result.id);
    const queuedId = queued.result.id;
    await executeSwarm(repository, queuedId, async () => JSON.stringify({ summary: "Invalid evidence", evidenceIds: ["unknown"], uncertainty: "", holdProposals: [] }));
    const final = repository.snapshot()!.scenario;
    assert.ok(final.executions.some(entry => entry.workflowId === queuedId && entry.warning?.includes("unknown evidence") && entry.source === "demonstration"));
    const plan = optimise({ ...final, orders: final.orders.filter(order => !order.workflowId) }, operationId);
    const delivery = plan.deliveries[0];
    assert.ok(validateProposals(final, [{ ...delivery, route: { ...delivery.route, status: "Blocked" } }, delivery]).length >= 2);
    assert.throws(() => agentInput("weather", final, operationId, 0, plan, []));
    const liveOrder = final.orders.find(order => order.status === "In transit" && order.routeId)!;
    const command = { action: "runSimulation", event: { type: "road-block", restrictionId: liveOrder.routeId! } } as const;
    const applied = repository.mutate({ id: randomUUID(), signature: "closure" }, scenario => {
      const change = execute(scenario, command);
      assert.ok(change.result.ok);
      const trigger = triggerFor(command, change.scenario)!;
      assert.deepEqual(trigger.stages, ["route", "logistics"]);
      const next = queueSwarm(change.scenario, trigger);
      assert.equal(queueSwarm(next.scenario, trigger).scenario, next.scenario);
      return next;
    });
    assert.ok(applied.result.ok && applied.result.id);
    await executeSwarm(repository, applied.result.id, async () => { throw new Error("Mock offline"); });
    const revised = repository.snapshot()!.scenario;
    assert.ok(revised.comparison?.assignments?.some(entry => entry.orderId === liveOrder.id));
    assert.equal(revised.comparison?.approved, false);
    const rejected = execute(revised, { action: "runSimulation", event: { type: "reject-plan" } });
    assert.equal(rejected.scenario.comparison?.rejected, true);
    assert.equal(execute(rejected.scenario, { action: "runSimulation", event: { type: "approve-plan" } }).result.ok, false);
  } finally { repository.close(); }
});

test("transient 503 on Gemini retries and recovers within executeSwarm", async () => {
  const repository = new ScenarioRepository(":memory:");
  try {
    const queued = repository.mutate({ id: randomUUID(), signature: "transient-recovery" }, scenario => queueSwarm(scenario, manualTrigger()));
    assert.ok(queued.result.ok && queued.result.id);
    const id = queued.result.id;
    let calls = 0;
    await executeSwarm(repository, id, async () => {
      calls++;
      if (calls === 1) throw Object.assign(new Error("temporary 503"), { status: 503 });
      return JSON.stringify({ summary: "Recovered Gemini analysis", evidenceIds: [operationId], uncertainty: "Scenario data", holdProposals: [] });
    });
    const final = repository.snapshot()!.scenario;
    const workflow = final.workflows?.find(entry => entry.id === id);
    assert.equal(workflow?.source, "gemini");
    const execs = final.executions.filter(entry => entry.workflowId === id);
    assert.equal(execs.find(entry => entry.agentId === "weather")?.source, "provider");
    assert.equal(execs.find(entry => entry.agentId === "assessment")?.source, "provider");
  } finally { repository.close(); }
});

test("single-stage Gemini timeout falls back for that stage without disabling subsequent stages", async () => {
  const repository = new ScenarioRepository(":memory:");
  try {
    const previousTimeout = process.env.GEMINI_TIMEOUT_MS;
    process.env.GEMINI_TIMEOUT_MS = "100";
    try {
      const queued = repository.mutate({ id: randomUUID(), signature: "timeout-recovery" }, scenario => queueSwarm(scenario, manualTrigger()));
      assert.ok(queued.result.ok && queued.result.id);
      const id = queued.result.id;
      let calls = 0;
      await executeSwarm(repository, id, async () => {
        calls++;
        if (calls === 1) await new Promise(resolve => setTimeout(resolve, 250));
        return JSON.stringify({ summary: "Subsequent Gemini recovery", evidenceIds: [operationId], uncertainty: "Scenario data", holdProposals: [] });
      });
      const final = repository.snapshot()!.scenario;
      const workflow = final.workflows?.find(entry => entry.id === id);
      assert.equal(workflow?.source, "mixed");
      const execs = final.executions.filter(entry => entry.workflowId === id);
      assert.equal(execs.find(entry => entry.agentId === "weather")?.source, "demonstration");
      assert.equal(execs.find(entry => entry.agentId === "assessment")?.source, "provider");
    } finally {
      if (previousTimeout === undefined) delete process.env.GEMINI_TIMEOUT_MS;
      else process.env.GEMINI_TIMEOUT_MS = previousTimeout;
    }
  } finally { repository.close(); }
});
