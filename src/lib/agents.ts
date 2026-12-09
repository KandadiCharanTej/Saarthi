import { agents } from "@/data/scenario";
import { formatNumber, metrics, resourceTotals } from "@/lib/operations";
import type { AgentExecution, AgentTask, Scenario } from "@/types/operations";

export interface AgentProvider {
  execute(task: AgentTask, context: Readonly<Scenario>, signal?: AbortSignal): Promise<AgentExecution>;
}

export function demonstrateAgent(scenario: Scenario, index: number, operationId: string): AgentExecution {
  const agent = agents[index];
  const incident = scenario.incidents.find(entry => entry.id === operationId);
  const counts = metrics(scenario, operationId);
  const shortages = resourceTotals(scenario).filter(row => row.shortage).map(row => row.name.toLowerCase());
  const closures = scenario.restrictions.filter(restriction => restriction.active);
  const stock = scenario.suppliers.filter(supplier => supplier.available);
  const available = scenario.vehicles.filter(vehicle => vehicle.status === "Available");
  const workflow = [
    { input: "Fictional weather bulletin", output: incident?.weather || "No bulletin recorded", decision: "Carry the simulated weather conditions into the assessment." },
    { input: "Incident and affected regions", output: `${formatNumber(counts.population)} people in the selected operation`, decision: incident?.recommendation || "Review incident priorities." },
    { input: `${scenario.requests.length} demand records`, output: shortages.length ? `Stock gaps in ${shortages.join(", ")}` : "Available stock covers current unallocated demand", decision: `Review ${counts.critical.length} outstanding critical requests.` },
    { input: "Supplier availability and reservations", output: `${stock.length} suppliers open for allocation`, decision: "Review available stock against the demand gaps." },
    { input: "Fleet statuses and capacities", output: `${available.length} vehicles available for assignment`, decision: "Check payload capacity during vehicle assignment." },
    { input: "Simulated routes and road restrictions", output: `${closures.length} active road restrictions`, decision: "Escalate proposed diversions for operator review." },
    { input: "Order queue and assignments", output: `${counts.pending.length} orders awaiting approval`, decision: "Keep pending orders in the human approval queue." },
    { input: "Completed demonstration agent outputs", output: "Workflow review assembled", decision: "Review routing conflicts and pending orders before dispatch." },
  ];
  return {
    id: crypto.randomUUID(), agentId: agent.id, source: "demonstration", task: agent.specialty, time: new Date().toISOString(),
    ...workflow[index], status: agent.id === "route" && closures.length ? "Needs review" : "Complete",
    warning: agent.id === "route" && closures.length ? "One or more simulated restrictions require operator review." : undefined,
  };
}
