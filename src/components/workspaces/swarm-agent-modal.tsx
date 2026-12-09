"use client";

import { Badge, Detail, Details, Modal } from "@/components/ui/primitives";
import { agents } from "@/data/scenario";
import { formatDate, formatTime } from "@/lib/operations";
import type { Agent, AgentExecution } from "@/types/operations";

export const specialistDisplay: Record<string, { label: string; doing: string; nextStep: string }> = {
  weather: {
    label: "Weather Analyst",
    doing: "Checking weather conditions and rainfall outlook",
    nextStep: "Hands weather risk context to Emergency Analyst",
  },
  assessment: {
    label: "Emergency Analyst",
    doing: "Assessing affected areas, camps, and population exposure",
    nextStep: "Hands regional impact summary to Demand Planner",
  },
  demand: {
    label: "Demand Planner",
    doing: "Identifying urgent camp supply requirements and shortages",
    nextStep: "Hands ranked supply needs to Supply Finder",
  },
  supplier: {
    label: "Supply Finder",
    doing: "Finding available warehouse stock and reliable suppliers",
    nextStep: "Hands eligible stock allocations to Fleet Coordinator",
  },
  fleet: {
    label: "Fleet Coordinator",
    doing: "Assigning compatible vehicles with sufficient payload capacity",
    nextStep: "Hands vehicle matches to Route Planner",
  },
  route: {
    label: "Route Planner",
    doing: "Planning delivery corridors and checking road restrictions",
    nextStep: "Hands feasible routes to Relief Coordinator",
  },
  logistics: {
    label: "Relief Coordinator",
    doing: "Preparing the coordinated delivery plan for your review",
    nextStep: "Hands proposed relief orders to Plan Validator for safety checks",
  },
  orchestrator: {
    label: "Plan Validator",
    doing: "Verifying stock, vehicle capacity, and route safety before approval",
    nextStep: "Publishes validated orders in Response Plans for operator approval",
  },
};

export function AgentDetailModal({ selected, onClose, stage, ownExecutions }: {
  selected?: Agent;
  onClose: () => void;
  stage?: string;
  ownExecutions: AgentExecution[];
}) {
  return <Modal
    open={!!selected}
    onClose={onClose}
    title={selected ? (specialistDisplay[selected.id]?.label ?? selected.name) : "Specialist"}
    description={selected ? `Official role: ${selected.name} · ${selected.specialty}` : ""}
    drawer
  >
    {selected && <div className="dialog-body detail-body">
      <div className="notice">
        <div>
          <strong>What this specialist does</strong>
          <p>{specialistDisplay[selected.id]?.doing}. {specialistDisplay[selected.id]?.nextStep}.</p>
        </div>
      </div>
      <Details>
        <Detail label="Information received from">{selected.dependencies.map(id => specialistDisplay[id]?.label ?? id).join(", ") || "Open-Meteo & scenario bulletin"}</Detail>
        <Detail label="Latest status">{stage === selected.id ? "Running" : ownExecutions[0]?.status ?? "Ready"}</Detail>
        <Detail label="Last run">{ownExecutions[0] ? `${formatDate(ownExecutions[0].time)} · ${formatTime(ownExecutions[0].time)} IST` : "Awaiting run"}</Detail>
        <Detail label="Execution mode">{ownExecutions[0]?.source === "provider" ? `Gemini (${ownExecutions[0].model ?? "Live"})` : "Deterministic fallback"}</Detail>
      </Details>

      <section>
        <h3>Discoveries &amp; Recommendations</h3>
        {ownExecutions.length ? <div className="request-items">{ownExecutions.map(entry => <article className="request-item" key={entry.id}>
          <div className="inline-actions" style={{ justifyContent: "space-between", marginBottom: 6 }}>
            <strong>{entry.decision}</strong>
            <Badge tone={entry.source === "provider" ? "teal" : "amber"}>{entry.source === "provider" ? "Gemini" : "Deterministic"}</Badge>
          </div>
          <Details>
            <Detail label="What it received">{entry.input}</Detail>
            <Detail label="What it discovered">{entry.output}</Detail>
            <Detail label="Confidence / uncertainty">{entry.uncertainty || "Based on current scenario snapshot"}</Detail>
          </Details>
          {entry.warning && <p className="text-amber">{entry.warning}</p>}
          <details style={{ marginTop: 8 }}>
            <summary style={{ cursor: "pointer", fontSize: 12, color: "var(--info)", fontWeight: 550 }}>Technical details &amp; tool calls</summary>
            <Details>
              <Detail label="Duration">{entry.durationMs === undefined ? "—" : `${entry.durationMs} ms`}</Detail>
              <Detail label="Tools executed">{entry.tools?.join(", ") || "—"}</Detail>
              <Detail label="Cited evidence IDs">{entry.evidence?.join(", ") || "—"}</Detail>
            </Details>
          </details>
        </article>)}</div> : <p className="muted">This specialist has not run yet in the selected workflow.</p>}
      </section>
      <div className="muted" style={{ fontSize: 11.5 }}>Dependencies: {selected.dependencies.map(id => agents.find(a => a.id === id)?.name).join(", ") || "External weather & scenario seed"}</div>
    </div>}
  </Modal>;
}
