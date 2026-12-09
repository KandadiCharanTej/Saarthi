"use client";

import { ArrowDown, ArrowLeft, ArrowRight, Boxes, CloudRain, GitBranch, ListChecks, Play, Radio, RotateCcw, ShieldCheck, Truck, Workflow } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Button, Detail, Details, Empty, HelpHint, Modal, PageHeader, Panel, Progress, Select } from "@/components/ui/primitives";
import { agents } from "@/data/scenario";
import { formatDate, formatTime } from "@/lib/operations";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { SummaryStrip } from "./shared";

const icons = [CloudRain, Radio, ListChecks, Boxes, Truck, GitBranch, ShieldCheck, Workflow];

const friendlyAgents: Record<string, { label: string; doing: string; nextStep: string }> = {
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

export function Swarm() {
  const scenario = useOperations(state => state.scenario);
  const run = useOperations(state => state.runSwarm);
  const cancel = useOperations(state => state.cancelSwarm);
  const reset = useOperations(state => state.resetScenario);
  const operationId = useOperations(state => state.preferences.operationId);
  const resolve = useOperations(state => state.resolveConflict);
  const coordinate = useOperations(state => state.runCoordination);
  const showSimulation = useInterface(state => state.showSimulation);

  const [agentId, setAgentId] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [incident, setIncident] = useState("");
  const [historyId, setHistory] = useState("");
  const [mode, setMode] = useState<{ mode: string; model: string | null }>();

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/status", { signal: controller.signal })
      .then(response => response.json())
      .then(data => setMode(data.swarm))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const selected = agents.find(agent => agent.id === agentId);
  const history = (scenario.workflows ?? []).filter(entry => entry.stages).sort((a, b) => b.time.localeCompare(a.time));
  const workflow = history.find(entry => entry.id === historyId) ?? history.find(entry => entry.incidentId === (incident || operationId)) ?? history[0];
  const active = history.find(entry => entry.incidentId === (incident || operationId) && ["Queued", "Running", "Analysing", "Coordinating", "Validating", "Replanning"].includes(entry.status));
  const pending = scenario.orders.filter(order => order.status === "Pending approval");
  const latest = scenario.executions.filter(entry => entry.workflowId === workflow?.id && !!entry.workflowId).reverse();
  const ownExecutions = latest.filter(entry => entry.agentId === agentId);
  const stage = workflow?.currentAgent;
  const done = latest.filter(entry => entry.agentId !== "orchestrator" && entry.status === "Complete").length;
  const total = workflow?.stages?.length ?? 7;

  const executionSourceLabel = workflow?.source === "gemini"
    ? `Gemini AI (${workflow.model ?? mode?.model ?? "configured"})`
    : workflow?.source === "mixed"
      ? "Gemini AI with deterministic fallback"
      : workflow?.source === "deterministic"
        ? "Deterministic planning engine (fallback)"
        : mode?.model
          ? `Ready · Gemini configured (${mode.model})`
          : "Ready · Deterministic fallback (GEMINI_API_KEY not set)";

  return <>
    <PageHeader
      title="AI Coordination"
      description="Watch how specialized AI planners collaborate step-by-step to turn an emergency into a validated relief plan."
      action={<>
        <HelpHint label="How AI coordination works" text="Run AI Response Plan executes 7 specialists in sequence, passing structured findings between stages. Deterministic checks always validate stock, capacity, and routes before presenting orders for your approval." />
        <Button onClick={() => setConfirm(true)}><RotateCcw size={15} /> Reset Demo</Button>
        {active ? (
          <Button variant="danger" onClick={() => void cancel(active.id)}>Stop current run</Button>
        ) : (
        <Button variant="primary" title="Analyse the emergency with 7 AI specialists and generate delivery proposals" data-tour="ai-run-button" onClick={() => { setHistory(""); void run(incident || operationId); }}>
            <Play size={15} /> {workflow?.status === "Failed" ? "Retry AI Coordination" : "Run AI Coordination"}
          </Button>
        )}
      </>}
    />

    <div className={`notice workspace-panel ${workflow?.source === "gemini" || mode?.model ? "" : "warning-notice"}`}>
      <Workflow size={18} />
      <div>
        <strong>Execution engine: {executionSourceLabel}</strong>
        <p>Checking weather → Assessing emergency → Identifying requirements → Finding supplies → Assigning vehicles → Planning routes → Preparing response plan.</p>
      </div>
    </div>

    <div className="inline-actions workspace-panel" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
      <div className="inline-actions">
        <Select aria-label="Select emergency for AI coordination" value={incident || operationId} onChange={event => { setIncident(event.target.value); setHistory(""); }}>
          {scenario.incidents.map(entry => <option value={entry.id} key={entry.id}>{entry.name}</option>)}
        </Select>
        <Select aria-label="Select coordination run" value={historyId} onChange={event => setHistory(event.target.value)}>
          <option value="">Latest coordination run</option>
          {history.map(entry => <option key={entry.id} value={entry.id}>{formatTime(entry.time)} · {entry.trigger} · {entry.status}</option>)}
        </Select>
      </div>
      <div className="inline-actions">
        <Button title="Run deterministic allocation immediately without waiting for sequential AI analysis" disabled={planning} onClick={async () => { setPlanning(true); await coordinate(incident || operationId); setPlanning(false); }}>
          {planning ? "Calculating…" : "Quick deterministic allocation"}
        </Button>
        <Link href="/plans?status=Pending%20approval" className="button button-primary">Review Response Plan ({pending.length})</Link>
      </div>
    </div>

    <SummaryStrip items={[
      { label: "AI specialists", value: 7, detail: "Sequential collaborative pipeline" },
      { label: "Workflow status", value: workflow?.status ?? "Idle", detail: workflow?.trigger ? `Triggered by ${workflow.trigger}` : "Ready to start" },
      { label: "Stages completed", value: `${done} / ${total}`, detail: stage ? `Active: ${friendlyAgents[stage]?.label ?? stage}` : "Pipeline idle" },
      { label: "Proposals awaiting approval", value: pending.length, detail: "Human approval required" },
    ]} />

    <Panel
      title="Specialist Collaboration Pipeline"
      subtitle="Click any specialist card to inspect what information it received, what it discovered, and what it recommends"
      className="workspace-panel"
      action={<Badge tone={workflow?.source === "gemini" ? "teal" : "amber"}>{workflow?.source === "gemini" ? "Gemini AI" : "Deterministic / Hybrid"}</Badge>}
    >
      <div className="swarm-graph" data-tour="ai-pipeline">
        {agents.map((agent, index) => {
          const Icon = icons[index];
          const meta = friendlyAgents[agent.id] ?? { label: agent.name, doing: agent.specialty, nextStep: "Next stage" };
          const entry = latest.find(row => row.agentId === agent.id);
          const status = stage === agent.id ? "Running" : entry?.status ?? "Ready";
          return <div className="graph-slot" key={agent.id}>
            <button className={`agent-card ${status === "Running" ? "is-running" : ""}`} type="button" onClick={() => setAgentId(agent.id)}>
              <div className="agent-card-top">
                <span className="metric-icon violet"><Icon size={17} /></span>
                <Badge dot>{status}</Badge>
              </div>
              <strong>{meta.label}</strong>
              <small>{meta.doing}</small>
              <p>{entry?.decision ?? "Click Run AI Coordination to execute this specialist."}</p>
              <div className="agent-dependency"><ArrowRight size={12} /> {meta.nextStep}</div>
              <time className="mono">{entry ? `${formatTime(entry.time)} IST · ${entry.source === "provider" ? "Gemini" : "Deterministic"}` : "Not run yet"}</time>
            </button>
            {index < 3 ? <ArrowRight className="graph-arrow graph-arrow-right" size={16} aria-hidden />
              : index === 3 ? <ArrowDown className="graph-arrow graph-arrow-down" size={16} aria-hidden />
              : index < agents.length - 1 ? <ArrowLeft className="graph-arrow graph-arrow-left" size={16} aria-hidden /> : null}
          </div>;
        })}
      </div>
      <div className="swarm-progress">
        <span>Pipeline progress</span>
        <Progress value={Math.round((done / Math.max(1, total)) * 100)} label="Specialist execution progress" />
      </div>
    </Panel>

    <div className="analytics-grid workspace-panel">
      <Panel title="Specialist Discoveries & Handovers" subtitle="Step-by-step findings passed between specialists">
        <div className="activity-feed">
          {latest.length ? latest.slice(0, 10).map(entry => {
            const meta = friendlyAgents[entry.agentId];
            return <button key={entry.id} type="button" onClick={() => setAgentId(entry.agentId)}>
              <span className="timeline-dot" />
              <span>
                <strong>{meta?.label ?? entry.agentId}</strong>
                <small>{entry.output || "In progress…"}</small>
              </span>
              <time>{formatTime(entry.time)}</time>
            </button>;
          }) : <Empty title="No specialist runs in this session yet" detail="Click Run AI Coordination above to watch all 7 specialists collaborate." />}
        </div>
      </Panel>

      <div className="workspace-stack">
        <Panel title="Items Requiring Operator Review" subtitle="Conflicts or routes flagged by specialists before execution">
          <div className="panel-content">
            {workflow?.conflicts?.length ? (
              <ul className="plain-list">{workflow.conflicts.map(conflict => <li key={conflict}>{conflict}</li>)}</ul>
            ) : (
              <Empty title="No unresolved validation conflicts" detail="All generated delivery proposals passed stock, vehicle payload, and route checks." />
            )}
            {scenario.comparison && <div className="inline-actions" style={{ marginTop: 10 }}>
              <Button onClick={() => showSimulation(true)}><GitBranch size={15} /> Review diversion</Button>
              <Button disabled={scenario.conflictResolved} onClick={resolve}>Mark reviewed</Button>
            </div>}
          </div>
        </Panel>

        <Panel title="Next Step: Human Approval Queue" subtitle="Approve proposed deliveries before warehouse stock is reserved">
          <div className="panel-content">
            {pending.length ? <ul className="plain-list">{pending.map(order => <li key={order.id}><span className="mono">{order.id}</span><Badge>{order.priority}</Badge></li>)}</ul> : <p className="muted">No orders awaiting approval.</p>}
            <Link href="/plans?status=Pending%20approval" className="button button-primary">Open Response Plans</Link>
          </div>
        </Panel>
      </div>
    </div>

    <details className="panel workspace-panel">
      <summary className="panel-heading" style={{ cursor: "pointer" }}>
        <div>
          <h2>Technical Details (For Engineers & Judges)</h2>
          <p>Official agent identifiers, structured handover messages, and persisted audit events</p>
        </div>
        <span className="text-button">Expand technical logs</span>
      </summary>
      <div className="panel-content workspace-stack">
        <section>
          <h3>Structured Agent Handovers</h3>
          {(workflow?.messages?.length ?? 0) > 0 ? <ul className="plain-list">{workflow!.messages!.map(message => <li key={message.id}>
            <span>
              <strong>{agents.find(a => a.id === message.sender)?.name ?? message.sender} → {agents.find(a => a.id === message.receiver)?.name ?? message.receiver}</strong>
              <small className="block">{message.summary} · Evidence: {message.evidenceIds.join(", ") || "none"}</small>
            </span>
            <Badge tone={message.category === "warning" ? "amber" : "sky"}>{message.processed ? "Processed" : "Queued"}</Badge>
          </li>)}</ul> : <p className="muted">No handover messages recorded for the selected run.</p>}
        </section>
        <section>
          <h3>Recent Operational Audit Events</h3>
          <ul className="plain-list">{scenario.events.slice(0, 12).map(entry => <li key={entry.id}>
            <span><strong>{entry.title}</strong><small className="block">{entry.detail}</small></span>
            <small>{entry.source ?? "Exercise"} · {formatDate(entry.time)} {formatTime(entry.time)} IST</small>
          </li>)}</ul>
        </section>
      </div>
    </details>

    <Modal open={!!selected} onClose={() => setAgentId("")} title={selected ? (friendlyAgents[selected.id]?.label ?? selected.name) : "Specialist"} description={selected ? `Official role: ${selected.name} · ${selected.specialty}` : ""} drawer>
      {selected && <div className="dialog-body detail-body">
        <div className="notice">
          <div>
            <strong>What this specialist does</strong>
            <p>{friendlyAgents[selected.id]?.doing}. {friendlyAgents[selected.id]?.nextStep}.</p>
          </div>
        </div>
        <Details>
          <Detail label="Information received from">{selected.dependencies.map(id => friendlyAgents[id]?.label ?? id).join(", ") || "Open-Meteo & scenario bulletin"}</Detail>
          <Detail label="Latest status">{stage === selected.id ? "Running" : ownExecutions[0]?.status ?? "Ready"}</Detail>
          <Detail label="Last run">{ownExecutions[0] ? `${formatDate(ownExecutions[0].time)} · ${formatTime(ownExecutions[0].time)} IST` : "Awaiting run"}</Detail>
          <Detail label="Execution mode">{ownExecutions[0]?.source === "provider" ? `Gemini (${ownExecutions[0].model ?? "Live"})` : "Deterministic fallback"}</Detail>
        </Details>

        <section>
          <h3>Discoveries & Recommendations</h3>
          {ownExecutions.length ? <div className="request-items">{ownExecutions.map(entry => <article className="request-item" key={entry.id}>
            <strong>{entry.decision}</strong>
            <Details>
              <Detail label="What it received">{entry.input}</Detail>
              <Detail label="What it discovered">{entry.output}</Detail>
              <Detail label="Confidence / uncertainty">{entry.uncertainty || "Based on current scenario snapshot"}</Detail>
            </Details>
            {entry.warning && <p className="text-amber">{entry.warning}</p>}
            <details style={{ marginTop: 8 }}>
              <summary style={{ cursor: "pointer", fontSize: 12, color: "var(--info)", fontWeight: 550 }}>Technical details & tool calls</summary>
              <Details>
                <Detail label="Duration">{entry.durationMs === undefined ? "—" : `${entry.durationMs} ms`}</Detail>
                <Detail label="Tools executed">{entry.tools?.join(", ") || "—"}</Detail>
                <Detail label="Cited evidence IDs">{entry.evidence?.join(", ") || "—"}</Detail>
              </Details>
            </details>
          </article>)}</div> : <p className="muted">This specialist has not run yet in the selected workflow.</p>}
        </section>
      </div>}
    </Modal>

    <Modal open={confirm} onClose={() => setConfirm(false)} title="Reset demonstration scenario?" description="Restore the original shared SafeReach exercise records and clear AI execution history.">
      <div className="dialog-body detail-body">
        <div className="notice"><div><strong>What happens next</strong><p>Restores initial incidents, stock, vehicles, routes, and orders to their starting demonstration state.</p></div></div>
        <div className="dialog-actions">
          <Button onClick={() => setConfirm(false)}>Cancel</Button>
          <Button variant="danger" onClick={() => { void reset(); setConfirm(false); }}>Reset Demo</Button>
        </div>
      </div>
    </Modal>
  </>;
}
