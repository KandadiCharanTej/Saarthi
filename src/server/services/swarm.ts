import { createHash, randomUUID } from "node:crypto";
import { operationId } from "@/data/scenario";
import { SWARM_WORKFLOW_BUDGET_MS } from "@/lib/config";
import type { OperationalCommand } from "@/lib/api-contract";
import { optimise } from "@/lib/planning";
import { addAlert, newAlert, simulate } from "@/lib/simulation";
import type { AgentExecution, OperationalEvent, Scenario, WorkflowRun } from "@/types/operations";
import type { ScenarioRepository } from "@/server/db/repository";
import { runCoordination } from "./coordination";
import { geminiConfig, geminiGenerator, recommend, type Generate } from "./gemini";
import { agentInput, instructions, proposalId, specialists, validateProposals, type Specialist } from "./swarm-agents";
import { getWeather, weatherRisk } from "./weather";
import { externalRouting } from "./external-routing";
import { freezePositions } from "@/lib/tracking";

export const activePhases = ["Queued", "Running", "Analysing", "Coordinating", "Validating", "Replanning"];
type Trigger = { incidentId: string; reason: string; stages: Specialist[]; key?: string };
const targeted: Specialist[] = ["supplier", "fleet", "route", "logistics"];
const routeOnly: Specialist[] = ["route", "logistics"];
const now = () => new Date().toISOString();
const ok = (message: string, id?: string) => ({ ok: true as const, message, id });
const failed = (message: string) => ({ ok: false as const, message });

function log(scenario: Scenario, workflow: WorkflowRun, title: string, detail: string): Scenario {
  const event: OperationalEvent = { id: randomUUID(), entityId: workflow.incidentId, workflowId: workflow.id, time: now(),
    title, detail, source: "coordination", category: "swarm", severity: "Low" };
  return { ...scenario, events: [event, ...scenario.events] };
}
function setWorkflow(scenario: Scenario, updated: WorkflowRun) {
  return { ...scenario, workflows: [...(scenario.workflows ?? []).filter(entry => entry.id !== updated.id), updated] };
}
function operationalVersion(scenario: Scenario) {
  const { incidents, regions, camps, requests, suppliers, vehicles, routes, restrictions, orders, planning, comparison } = scenario;
  return createHash("sha256").update(JSON.stringify([incidents, regions, camps, requests, suppliers, vehicles, routes, restrictions, orders, planning, comparison])).digest("hex");
}

export function triggerFor(command: OperationalCommand, next: Scenario, affectedId?: string, previous?: Scenario): Trigger | undefined {
  const reason = command.action === "runSimulation" ? command.event.type : command.action;
  let incidentId = operationId;
  let stages: Specialist[] = targeted;
  switch (command.action) {
    case "saveIncident": {
      const before = previous?.incidents.find(entry => entry.id === command.id);
      if (command.id && before && before.weather === command.value.weather && before.risk === command.value.risk &&
        (before.severity === command.value.severity || !["High", "Critical"].includes(command.value.severity))) return;
      if (["Closed", "Contained"].includes(command.value.status)) return;
      incidentId = affectedId ?? operationId; stages = [...specialists]; break;
    }
    case "saveRequest":
      if (command.value.priority !== "Critical") return;
      incidentId = command.value.incidentId; stages = ["demand", ...targeted]; break;
    case "saveSupplier":
      if (command.value.available && command.value.access !== "Closed") return;
      break;
    case "saveInventory": case "adjustInventory": {
      const recent = next.alerts[0];
      if (!recent || Date.now() - Date.parse(recent.time) > 2500 || !["Low inventory", "Critical supply shortage"].includes(recent.category)) return;
      stages = ["demand", ...targeted]; break;
    }
    case "saveVehicle":
      if (command.value.status !== "Breakdown") return;
      stages = ["fleet", ...routeOnly]; break;
    case "saveRestriction":
      if (!command.value.active) return;
      stages = routeOnly; break;
    case "changeOrder": {
      if (command.status !== "Delayed") return;
      const order = next.orders.find(entry => entry.id === command.id);
      incidentId = next.requests.find(request => request.id === order?.requestId)?.incidentId ?? operationId;
      stages = routeOnly; break;
    }
    case "reportTelemetry": {
      const impactedOrder = next.orders.find(order => order.vehicleId === command.vehicleId && order.status === "Replanning required");
      if (!impactedOrder) return;
      incidentId = next.requests.find(request => request.id === impactedOrder.requestId)?.incidentId ?? operationId;
      stages = routeOnly; break;
    }
    case "runSimulation":
      incidentId = command.incidentId ?? operationId;
      if (command.event.type === "road-block") stages = routeOnly;
      else if (command.event.type === "vehicle-breakdown") stages = ["fleet", ...routeOnly];
      else if (command.event.type === "delivery-delay") stages = ["demand", ...routeOnly];
      else if (command.event.type === "supplier-unavailable") stages = targeted;
      else if (command.event.type === "start-flood") stages = [...specialists];
      else if (["demand-surge", "supplier-shortage", "critical-request"].includes(command.event.type)) stages = ["demand", ...targeted];
      else return;
      break;
    default: return;
  }
  if (!["saveIncident", "saveRequest"].includes(command.action)) {
    const impacted = next.orders.find(order => order.status === "Replanning required");
    const request = next.requests.find(entry => entry.id === impacted?.requestId);
    incidentId = request?.incidentId ?? incidentId;
  }
  return { incidentId, reason, stages, key: next.events[0]?.id };
}

export function queueSwarm(scenario: Scenario, trigger: Trigger) {
  const incident = scenario.incidents.find(entry => entry.id === trigger.incidentId);
  if (!incident || ["Closed", "Contained"].includes(incident.status)) return { scenario, result: failed("Choose an active emergency.") };
  const receipt = trigger.key ? `SW-${trigger.key}` : undefined;
  if (receipt && scenario.workflows?.some(entry => entry.id === receipt)) return { scenario, result: ok("Event already assessed.", receipt) };
  const active = scenario.workflows?.find(entry => entry.stages && entry.incidentId === incident.id && activePhases.includes(entry.status));
  if (active && !trigger.key) return { scenario, result: ok("Swarm already running.", active.id) };
  if (scenario.workflows?.some(entry => entry.stages && entry.incidentId === incident.id && entry.trigger === trigger.reason &&
    Date.now() - Date.parse(entry.time) < 1500) && trigger.key && active) return { scenario, result: ok("Related events coalesced.", active.id) };
  const workflow: WorkflowRun = { id: receipt ?? `SW-${randomUUID()}`, incidentId: incident.id, status: "Queued", time: now(), orderIds: [],
    summary: "Waiting for specialist execution.", trigger: trigger.reason, stages: trigger.stages, messages: [] };
  const previous = active ? setWorkflow(scenario, { ...active, status: "Cancelled", completedAt: now(), summary: "Superseded by a newer operational event." }) : scenario;
  return { scenario: log(setWorkflow(previous, workflow), workflow, "Swarm queued", trigger.reason), result: ok("Swarm queued", workflow.id) };
}

export const manualTrigger = (incidentId = operationId): Trigger => ({ incidentId, reason: "operator", stages: [...specialists] });

export function cancelSwarm(scenario: Scenario, id: string) {
  const workflow = scenario.workflows?.find(row => row.id === id && row.stages && activePhases.includes(row.status));
  if (!workflow) return { scenario, result: failed("There is no active swarm execution to cancel.") };
  const executions = scenario.executions.map(entry => entry.workflowId === id && entry.status === "Running"
    ? { ...entry, status: "Needs review" as const, warning: "Execution cancelled by operator.", completedAt: now() } : entry);
  return { scenario: log(setWorkflow({ ...scenario, executions }, { ...workflow, status: "Cancelled", currentAgent: undefined, completedAt: now(), summary: "Cancelled by operator." }),
    workflow, "Swarm cancelled", "The operator stopped the workflow before publication."), result: ok("Swarm cancelled.", id) };
}

export async function executeSwarm(repository: ScenarioRepository, id: string, generate?: Generate, providerAllowed = true) {
  const config = geminiConfig();
  let provider = providerAllowed ? generate ?? geminiGenerator(config) : undefined;
  let fallbackReason = provider ? "" : providerAllowed ? "GEMINI_API_KEY is unset. Deterministic exercise execution." : "Public Gemini request budget reached. Deterministic execution.";
  type Update = (scenario: Scenario, workflow: WorkflowRun) => Scenario;
  function write(description: string, update: Update, queued = false) {
    return repository.mutate({ id: randomUUID(), signature: description }, scenario => {
      const workflow = scenario.workflows?.find(entry => entry.id === id);
      if (!workflow || !activePhases.includes(workflow.status) || (queued && workflow.status !== "Queued")) return { scenario, result: failed("Workflow is no longer available.") };
      return { scenario: update(scenario, workflow), result: ok(description, id) };
    });
  }
  const claimed = write("claim", (scenario, workflow) =>
    log(setWorkflow(scenario, { ...workflow, status: "Running", source: provider ? "gemini" : "deterministic", model: provider ? config.model : undefined,
      snapshotRevision: undefined, summary: fallbackReason || "Gemini analysis requested." }), workflow, "Swarm started", fallbackReason || config.model), true);
  if (!claimed.result.ok) return;
  const initial = claimed.scenario;
  const workflow = initial.workflows!.find(row => row.id === id)!;
  const version = operationalVersion(initial);
  const originalPlan = optimise(initial, workflow.incidentId);
  const canDivert = initial.orders.some(order => ["Blocked", "Replanning required"].includes(order.status) &&
    initial.requests.some(request => request.id === order.requestId && request.incidentId === workflow.incidentId));
  const affected = canDivert ? initial.orders.find(order => order.status === "Replanning required" &&
    initial.requests.some(request => request.id === order.requestId && request.incidentId === workflow.incidentId)) : undefined;
  const request = initial.requests.find(row => row.id === affected?.requestId);
  const external = affected && request && !generate ? (await externalRouting.plan(initial, affected.supplierId, request.campId,
    affected.stockIssued ? initial.vehicles.find(row => row.id === affected?.vehicleId)?.location : undefined)).routes.filter(route => route.source === "external") : [];
  const diversion = canDivert ? simulate(initial, { type: "replan" }, workflow.incidentId, external).scenario.comparison : undefined;
  const incident = initial.incidents.find(row => row.id === workflow.incidentId)!;
  const weather = workflow.stages?.includes("weather") && !generate && process.env.NODE_ENV !== "test" ? await getWeather(incident.location) : undefined;
  const stages = workflow.stages as Specialist[];
  const handover: { sender: string; summary: string; payload: unknown }[] = [];
  const budgetEnds = Date.now() + SWARM_WORKFLOW_BUDGET_MS;
  let held: string[] = [];
  let liveCount = 0;
  try {
    for (const [index, stage] of stages.entries()) {
      const start = now();
      const executionId = randomUUID();
      const input = agentInput(stage, initial, workflow.incidentId, claimed.revision, originalPlan, handover.slice(-2), diversion);
      if (stage === "weather" && weather) {
        const risk = weatherRisk(weather, incident, initial.restrictions.filter(row => row.active).length);
        input.data.facts.push({ observed: weather.current, forecast: weather.hourly.slice(0, 6), source: weather.state, fetchedAt: weather.fetchedAt, risk });
        input.tools.push("Read Open-Meteo and operational risk");
        input.fallback.summary = weather.current ? `Open-Meteo ${weather.state.toLowerCase()}: ${weather.current.temperature_2m}°C, ${weather.current.wind_speed_10m} km/h wind. Operational outlook: ${risk?.level}.` : "Open-Meteo unavailable. Exercise weather bulletin remains the scenario input.";
      }
      const record: AgentExecution = { id: executionId, agentId: stage, workflowId: id, task: instructions[stage], status: "Running", time: start,
        source: "demonstration", input: `Snapshot #${claimed.revision} · ${input.data.facts.length} evidence records · ${input.data.handover.length} handovers`, output: "", decision: "", tools: input.tools };
      if (!write("start specialist", (scenario, current) => log(setWorkflow({ ...scenario, executions: [...scenario.executions, record] },
        { ...current, status: canDivert ? "Replanning" : stage === "logistics" ? "Coordinating" : "Analysing", currentAgent: stage, snapshotRevision: claimed.revision,
          messages: current.messages?.map(message => message.receiver === stage ? { ...message, processed: true } : message) }), current, `${stage} started`, input.tools.join(" · "))).result.ok) return;
      let recommendation = input.fallback;
      let source: AgentExecution["source"] = "demonstration";
      if (provider && Date.now() >= budgetEnds) {
        fallbackReason = "Gemini workflow time budget reached.";
        provider = undefined;
      }
      if (provider) {
        try {
          const result = await recommend(provider, instructions[stage], input.data, Math.min(config.timeout, Math.max(100, budgetEnds - Date.now())));
          if (result.evidenceIds.some(value => !input.data.evidenceIds.includes(value)) ||
            result.holdProposals.some(value => !/^proposal-[1-8]$/.test(value) || !input.data.evidenceIds.includes(value))) throw new Error("Gemini cited an unknown evidence or proposal ID.");
          recommendation = result;
          source = "provider";
          liveCount++;
        } catch (issue) {
          fallbackReason = issue instanceof Error ? issue.message : "Gemini analysis unavailable.";
          provider = undefined;
        }
      }
      if (stage === "logistics") held = recommendation.evidenceIds.length ? recommendation.holdProposals : [];
      handover.push({ sender: stage, summary: recommendation.summary, payload: recommendation });
      const completedAt = now();
      if (!write("finish specialist", (scenario, current) => {
        const message = { id: randomUUID(), workflowId: id, sender: stage, receiver: stages[index + 1] ?? "orchestrator",
          category: source === "demonstration" && !!config.key ? "warning" as const : "recommendation" as const,
          summary: recommendation.summary, evidenceIds: recommendation.evidenceIds, payload: recommendation, time: completedAt, processed: false };
        const executions = scenario.executions.map(entry => entry.id === executionId ? {
          ...record, source, status: "Complete" as const, completedAt, durationMs: Date.parse(completedAt) - Date.parse(start),
          output: recommendation.summary, decision: recommendation.summary, structuredOutput: recommendation, evidence: recommendation.evidenceIds,
          uncertainty: recommendation.uncertainty, warning: source === "demonstration" ? fallbackReason : undefined, model: source === "provider" ? config.model : undefined,
        } : entry);
        return log(setWorkflow({ ...scenario, executions }, { ...current, messages: [...current.messages ?? [], message] }), current, `${stage} completed`, message.summary);
      }).result.ok) return;
    }
    write("validating", (scenario, current) => setWorkflow(scenario, { ...current, status: "Validating", currentAgent: "orchestrator" }));
    write("publish", (scenario, current) => {
      const changed = operationalVersion(scenario) !== version;
      const pendingDiversion = scenario.orders.some(order => ["Blocked", "Replanning required"].includes(order.status) &&
        scenario.requests.some(request => request.id === order.requestId && request.incidentId === workflow.incidentId));
      const freshPlan = changed ? optimise(scenario, workflow.incidentId) : originalPlan;
      const conflicts = validateProposals(scenario, freshPlan.deliveries);
      const hold = changed ? [] : held;
      const deliveries = freshPlan.deliveries.filter((_, index) => !conflicts.some(conflict => conflict.startsWith(`${proposalId(index)}:`)));
      const reviewNotes = new Map(freshPlan.deliveries.flatMap((delivery, index) => hold.includes(proposalId(index)) ? [
        [delivery.vehicle.id, handover.find(entry => entry.sender === "logistics")?.summary ?? "Review the Logistics recommendation before approval."] as const,
      ] : []));
      const allocated = deliveries.flatMap(delivery => delivery.items).reduce((sum, item) => sum + item.quantity, 0);
      const heldDeliveries = freshPlan.deliveries.filter(delivery => !deliveries.includes(delivery));
      const plan = { ...freshPlan, deliveries, allocated, unfulfilled: freshPlan.totalDemand - allocated,
        vehicles: new Set(deliveries.map(delivery => delivery.vehicle.id)).size,
        kilometers: deliveries.reduce((sum, delivery) => sum + (delivery.route.kilometers ?? 0), 0),
        criticalAllocated: deliveries.filter(delivery => delivery.priority === "Critical" || scenario.requests.find(request => request.id === delivery.requestId)?.priority === "Critical")
          .flatMap(delivery => delivery.items).reduce((sum, item) => sum + item.quantity, 0),
        unmet: [...freshPlan.unmet, ...heldDeliveries.flatMap(delivery => delivery.items.map(item => ({
          requestId: delivery.requestId, resource: item.resource, quantity: item.quantity, reason: "Held during operator or constraint review.",
        })))],
      };
      const completed: WorkflowRun = { ...current, currentAgent: undefined, completedAt: now(),
        source: liveCount === 0 ? "deterministic" : liveCount === stages.length ? "gemini" : "mixed",
        conflicts: [...conflicts, ...(changed ? ["Operational records changed. Recomputed against current commitments."] : []),
          ...hold.map(key => `${key}: held for operator review based on the Logistics recommendation.`)],
        messages: current.messages?.map(message => ({ ...message, processed: true })),
      };
      let next = scenario;
      if (pendingDiversion) {
        const revised = scenario.comparison && !scenario.comparison.approved && !scenario.comparison.rejected ? { scenario, message: "Diversion already awaiting review." } : simulate(freezePositions(scenario, Date.now()), { type: "replan" }, workflow.incidentId, external);
        const comparison = revised.scenario.comparison;
        next = setWorkflow({ ...revised.scenario, comparison: comparison ? { ...comparison, workflowId: id } : undefined },
          { ...completed, status: comparison ? "Awaiting approval" : "Replanning required", summary: revised.message });
      } else {
        const publication = runCoordination(scenario, workflow.incidentId, undefined, { workflow: completed, plan, reviewNotes });
        next = publication.result.ok ? publication.scenario
          : setWorkflow(scenario, { ...completed, status: "Partially completed", summary: publication.result.message });
      }
      const final = next.workflows?.find(entry => entry.id === id) ?? completed;
      const execution: AgentExecution = { id: randomUUID(), agentId: "orchestrator", workflowId: id, source: "demonstration", status: final.status === "Failed" ? "Needs review" : "Complete",
        task: "Validate and publish proposals", input: `Snapshot #${claimed.revision}`, output: final.summary, decision: final.summary, time: final.completedAt ?? now(),
        tools: ["Validate demand, stock, vehicles and routes", "Publish for human approval"], evidence: final.orderIds, warning: final.conflicts?.join(" · ") || undefined };
      return log({ ...next, executions: [...next.executions, execution] }, final, "Swarm validation completed", final.summary);
    });
  } catch {
    write("workflow failure", (scenario, current) => addAlert(setWorkflow(scenario, { ...current, status: "Failed", currentAgent: undefined, completedAt: now(),
      summary: "Execution failed. Retry the workflow after reviewing the operational records." }),
      newAlert("Agent failure", "Swarm execution failed", "Partial activity remains available in the execution timeline.", "High", current.incidentId)));
  }
}
