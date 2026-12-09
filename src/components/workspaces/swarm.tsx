"use client";

import { ArrowDown, ArrowLeft, ArrowRight, Boxes, CloudRain, GitBranch, ListChecks, Play, Radio, RotateCcw, ShieldCheck, Truck, Workflow } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { agents } from "@/data/scenario";
import { formatDate, formatTime } from "@/lib/operations";
import { Badge, Button, Detail, Details, Empty, Modal, PageHeader, Panel, Progress, Select } from "@/components/ui/primitives";
import { useOperations } from "@/store/operations";
import { useInterface } from "@/store/interface";
import { SummaryStrip } from "./shared";

const icons = [CloudRain, Radio, ListChecks, Boxes, Truck, GitBranch, ShieldCheck, Workflow];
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
    void fetch("/api/status", { signal: controller.signal }).then(response => response.json()).then(data => setMode(data.swarm)).catch(() => undefined);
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
  return <>
    <PageHeader title="AI Swarm Centre" description="Inspect specialist dependencies, exercise decisions, and the human approval queue." action={<>
      <Button onClick={() => setConfirm(true)}><RotateCcw size={15} /> Reset</Button>
      {active ? <Button onClick={() => void cancel(active.id)}>Cancel run</Button> : <Button variant="primary" onClick={() => { setHistory(""); void run(incident || operationId); }}><Play size={15} /> {workflow?.status === "Failed" ? "Retry swarm" : "Run AI Swarm"}</Button>}
    </>} />
    <div className="notice workspace-panel"><Workflow size={18} /><span><strong>{mode ? mode.model ? `Gemini configured · ${mode.model}` : "Deterministic mode · Gemini key unset" : "Checking provider configuration"}</strong>
      {workflow?.source && ` · Selected run: ${workflow.source === "mixed" ? "Gemini and deterministic fallback" : workflow.source}`}</span></div>
    <div className="inline-actions workspace-panel"><Select aria-label="Swarm emergency" value={incident || operationId} onChange={event => { setIncident(event.target.value); setHistory(""); }}>
      {scenario.incidents.map(entry => <option value={entry.id} key={entry.id}>{entry.name}</option>)}
    </Select><Select aria-label="Execution history" value={historyId} onChange={event => setHistory(event.target.value)}>
      <option value="">Latest workflow</option>{history.map(entry => <option key={entry.id} value={entry.id}>{formatTime(entry.time)} · {entry.trigger} · {entry.status}</option>)}
    </Select></div>
    <SummaryStrip items={[{ label: "Specialist agents", value: 7 }, { label: "Workflow status", value: workflow?.status ?? "Idle" },
      { label: "Completed specialists", value: `${done} / ${total}` }, { label: "Orders awaiting approval", value: pending.length }]} />
    <Panel title="Relief coordination" subtitle="Rank requests, select available stock and fleet capacity, and generate orders for human review."
      className="workspace-panel" action={<Button variant="primary" disabled={planning} onClick={async () => {
        setPlanning(true);
        await coordinate();
        setPlanning(false);
      }}><Workflow size={15} /> {planning ? "Calculating…" : "Plan relief deliveries"}</Button>}>
      <div className="panel-content">
        {scenario.workflows?.length ? <ul className="plain-list">{[...scenario.workflows].reverse().slice(0, 5).map(entry => <li key={entry.id}>
          <div><strong>{entry.id}</strong><p className="muted">{entry.summary}</p></div><Badge tone={entry.status === "Awaiting approval" ? "amber" : entry.status === "Failed" ? "red" : "sky"}>{entry.status}</Badge>
        </li>)}</ul> : <p className="muted">Generated proposals will appear here and in the Relief Operations approval queue.</p>}
        <Link href="/operations?status=Pending%20approval" className="button button-secondary">Review proposed orders</Link>
      </div>
    </Panel>
    <Panel title="Agent collaboration" subtitle="Select an agent to inspect its inputs, decisions, dependencies, and execution history" className="workspace-panel" action={<Badge tone="amber">Exercise workflow</Badge>}>
      <div className="swarm-graph">{agents.map((agent, index) => {
        const Icon = icons[index];
        const entry = latest.find(row => row.agentId === agent.id);
        const status = stage === agent.id ? "Running" : entry?.status ?? "Ready";
        return <div className="graph-slot" key={agent.id}><button className="agent-card" type="button" onClick={() => setAgentId(agent.id)}>
          <div className="agent-card-top"><span className="metric-icon violet"><Icon size={18} /></span><Badge dot>{status}</Badge></div>
          <strong>{agent.name}{agent.id === "orchestrator" ? "" : " Agent"}</strong><small>{agent.specialty}</small>
          <p>{entry?.decision ?? "Awaiting demonstration execution"}</p>
          <div className="agent-dependency"><ArrowRight size={13} /> {agent.dependencies.map(id => agents.find(item => item.id === id)?.name).join(" + ") || "Weather bulletin"}</div>
          <time className="mono">{entry ? `${formatTime(entry.time)} IST` : "No execution yet"}</time>
        </button>{index < 3 ? <ArrowRight className="graph-arrow graph-arrow-right" size={16} aria-hidden />
          : index === 3 ? <ArrowDown className="graph-arrow graph-arrow-down" size={16} aria-hidden />
          : index < agents.length - 1 ? <ArrowLeft className="graph-arrow graph-arrow-left" size={16} aria-hidden /> : null}</div>;
      })}</div>
      <div className="swarm-progress"><span>Execution progress</span><Progress value={Math.round(done / total * 100)} label="Specialist execution progress" /></div>
    </Panel>
    <div className="analytics-grid">
      <Panel title="Workflow timeline" subtitle="Persisted specialist execution and validation">
        <div className="activity-feed">{latest.slice(0, 10).map(entry => <button key={entry.id} type="button" onClick={() => setAgentId(entry.agentId)}><span className="timeline-dot" /><span><strong>{agents.find(agent => agent.id === entry.agentId)?.name}</strong><small>{entry.output}</small></span><time>{formatTime(entry.time)}</time></button>)}</div>
        <div className="panel-content"><h3>Agent handovers</h3><ul className="plain-list">{(workflow?.messages ?? []).map(message => <li key={message.id}>
          <span><strong>{agents.find(agent => agent.id === message.sender)?.name} → {agents.find(agent => agent.id === message.receiver)?.name}</strong><small className="block">{message.summary}</small></span>
          <Badge tone={message.category === "warning" ? "amber" : "sky"}>{message.processed ? "Processed" : "Queued"}</Badge>
        </li>)}</ul></div>
      </Panel>
      <div className="workspace-stack">
        <Panel title="Conflict review" subtitle="Operator review of unresolved routing constraints">
          <div className="panel-content">{workflow?.conflicts?.length ? <ul className="plain-list">{workflow.conflicts.map(conflict => <li key={conflict}>{conflict}</li>)}</ul> : <Empty title="No unresolved proposal validation conflicts" detail="Conflicts and stale-context recalculations appear here." />}
            {scenario.comparison && <div className="inline-actions"><Button onClick={() => showSimulation(true)}><GitBranch size={15} /> Review diversion</Button><Button disabled={scenario.conflictResolved} onClick={resolve}>Mark reviewed</Button></div>}</div>
        </Panel>
        <Panel title="Pending human approvals" subtitle="Operator approval is required before reserving stock">
          <div className="panel-content">{pending.length ? <ul className="plain-list">{pending.map(order => <li key={order.id}><span className="mono">{order.id}</span><Badge>{order.priority}</Badge></li>)}</ul> : <p className="muted">No pending orders.</p>}
            <Link href="/operations?status=Pending%20approval" className="button button-secondary">Open approval queue</Link></div>
        </Panel>
      </div>
    </div>
    <Panel title="Operational audit trail" subtitle="Recorded order decisions, scenario events, and operator changes" className="mt-4">
      <div className="panel-content"><ul className="plain-list">
        {scenario.events.slice(0, 12).map(entry => <li key={entry.id}><span><strong>{entry.title}</strong><small className="block">{entry.detail}</small></span>
          <small>{entry.source ?? "Exercise"} · {formatDate(entry.time)} {formatTime(entry.time)} IST</small></li>)}
      </ul></div>
    </Panel>
    <Modal open={!!selected} onClose={() => setAgentId("")} title={selected?.name ?? "Agent"} description={selected?.specialty} drawer>
      {selected && <div className="dialog-body detail-body">
        <Details><Detail label="Dependencies">{selected.dependencies.map(id => agents.find(agent => agent.id === id)?.name).join(", ") || "Simulated weather feed"}</Detail>
          <Detail label="Assigned task">{ownExecutions[0]?.task ?? selected.specialty}</Detail><Detail label="Latest status">{stage === selected.id ? "Running" : ownExecutions[0]?.status ?? "Ready"}</Detail>
          <Detail label="Latest execution">{ownExecutions[0] ? `${formatDate(ownExecutions[0].time)} · ${formatTime(ownExecutions[0].time)} IST` : "Awaiting run"}</Detail></Details>
        <section><h3>Agent communications and decisions</h3>{ownExecutions.length ? <div className="request-items">{ownExecutions.map(entry => <article className="request-item" key={entry.id}>
          <strong>{entry.decision}</strong><Details><Detail label="Input summary">{entry.input}</Detail><Detail label="Output summary">{entry.output}</Detail></Details>
          <Details><Detail label="Execution source">{entry.source === "provider" ? entry.model ?? "Gemini" : "Deterministic exercise"}</Detail>
            <Detail label="Duration">{entry.durationMs === undefined ? "—" : `${entry.durationMs} ms`}</Detail>
            <Detail label="Tool operations">{entry.tools?.join(", ") || "—"}</Detail><Detail label="Evidence">{entry.evidence?.join(", ") || "—"}</Detail>
            <Detail label="Uncertainty">{entry.uncertainty || "—"}</Detail></Details>
          {entry.warning && <p className="text-amber">{entry.warning}</p>}
        </article>)}</div> : <p className="muted">This agent has no recorded demonstration executions.</p>}</section>
      </div>}
    </Modal>
    <Modal open={confirm} onClose={() => setConfirm(false)} title="Reset demonstration scenario?" description="Restore the original shared exercise records and clear execution history.">
      <div className="dialog-body dialog-actions"><Button onClick={() => setConfirm(false)}>Cancel</Button><Button variant="danger" onClick={() => { void reset(); setConfirm(false); }}>Reset scenario</Button></div>
    </Modal>
  </>;
}
