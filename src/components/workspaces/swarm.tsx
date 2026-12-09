"use client";

import { ArrowDown, ArrowRight, Boxes, CloudRain, GitBranch, ListChecks, Pause, Play, Radio, RotateCcw, ShieldCheck, Truck, Workflow } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { agents } from "@/data/scenario";
import { formatDate, formatTime } from "@/lib/operations";
import { Badge, Button, Detail, Details, Empty, Modal, PageHeader, Panel, Progress } from "@/components/ui/primitives";
import { useOperations } from "@/store/operations";
import { useInterface } from "@/store/interface";
import { SummaryStrip } from "./shared";

const icons = [CloudRain, Radio, ListChecks, Boxes, Truck, GitBranch, ShieldCheck, Workflow];
export function Swarm() {
  const scenario = useOperations(state => state.scenario);
  const run = useOperations(state => state.runSwarm);
  const pause = useOperations(state => state.pauseSwarm);
  const reset = useOperations(state => state.resetSwarm);
  const resolve = useOperations(state => state.resolveConflict);
  const showSimulation = useInterface(state => state.showSimulation);
  const [agentId, setAgentId] = useState("");
  const [confirm, setConfirm] = useState(false);
  const selected = agents.find(agent => agent.id === agentId);
  const ownExecutions = scenario.executions.filter(entry => entry.agentId === agentId).reverse();
  const pending = scenario.orders.filter(order => order.status === "Pending approval");
  const latest = [...scenario.executions].reverse();
  const stage = scenario.swarmStatus === "Running" ? agents[scenario.swarmCursor]?.id : undefined;
  const routeConflict = latest.find(entry => entry.agentId === "route" && entry.warning);
  return <>
    <PageHeader title="AI Swarm Centre" description="Inspect specialist dependencies, exercise decisions, and the human approval queue." action={<>
      <Button onClick={() => setConfirm(true)}><RotateCcw size={15} /> Reset</Button>
      {scenario.swarmStatus === "Running" ? <Button onClick={pause}><Pause size={15} /> Pause demo</Button> : <Button variant="primary" onClick={run}><Play size={15} /> {scenario.swarmStatus === "Paused" ? "Resume demonstration" : "Run demonstration"}</Button>}
    </>} />
    <div className="notice workspace-panel"><Workflow size={18} /><span><strong>Demonstration execution</strong> · Outputs are seeded examples or deterministic summaries of scenario records. Gemini integration is planned for Prompt 2.</span></div>
    <SummaryStrip items={[{ label: "Specialist agents", value: agents.length }, { label: "Workflow status", value: scenario.swarmStatus },
      { label: "Current run stages", value: `${scenario.swarmCursor} / ${agents.length}` }, { label: "Orders awaiting approval", value: pending.length }]} />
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
        </button>{index !== agents.length - 1 && <ArrowDown className="graph-arrow" size={15} aria-hidden />}</div>;
      })}</div>
      <div className="swarm-progress"><span>Execution progress</span><Progress value={Math.round(scenario.swarmCursor / agents.length * 100)} label="Demonstration workflow progress" /></div>
    </Panel>
    <div className="analytics-grid">
      <Panel title="Workflow timeline" subtitle="Demonstration activity and decisions">
        <div className="activity-feed">{latest.slice(0, 10).map(entry => <button key={entry.id} type="button" onClick={() => setAgentId(entry.agentId)}><span className="timeline-dot" /><span><strong>{agents.find(agent => agent.id === entry.agentId)?.name}</strong><small>{entry.output}</small></span><time>{formatTime(entry.time)}</time></button>)}</div>
      </Panel>
      <div className="workspace-stack">
        <Panel title="Conflict review" subtitle="Operator review of unresolved routing constraints">
          <div className="panel-content">{routeConflict ? <><Badge>{scenario.conflictResolved ? "Complete" : "Needs review"}</Badge><p>{routeConflict.warning}</p><p className="muted">{routeConflict.decision}</p>
            <div className="inline-actions"><Button onClick={() => showSimulation(true)}><GitBranch size={15} /> Compare diversion</Button><Button disabled={scenario.conflictResolved} onClick={resolve}>Mark reviewed</Button></div>
          </> : <Empty title="No routing conflict identified" detail="Run the exercise to evaluate current restrictions." />}</div>
        </Panel>
        <Panel title="Pending human approvals" subtitle="Operator approval is required before reserving stock">
          <div className="panel-content">{pending.length ? <ul className="plain-list">{pending.map(order => <li key={order.id}><span className="mono">{order.id}</span><Badge>{order.priority}</Badge></li>)}</ul> : <p className="muted">No pending orders.</p>}
            <Link href="/operations?status=Pending%20approval" className="button button-secondary">Open approval queue</Link></div>
        </Panel>
      </div>
    </div>
    <Modal open={!!selected} onClose={() => setAgentId("")} title={selected?.name ?? "Agent"} description={selected?.specialty} drawer>
      {selected && <div className="dialog-body detail-body"><Badge tone="amber">Demonstration data</Badge>
        <Details><Detail label="Dependencies">{selected.dependencies.map(id => agents.find(agent => agent.id === id)?.name).join(", ") || "Simulated weather feed"}</Detail>
          <Detail label="Assigned task">{ownExecutions[0]?.task ?? selected.specialty}</Detail><Detail label="Latest status">{stage === selected.id ? "Running" : ownExecutions[0]?.status ?? "Ready"}</Detail>
          <Detail label="Latest execution">{ownExecutions[0] ? `${formatDate(ownExecutions[0].time)} · ${formatTime(ownExecutions[0].time)} IST` : "Awaiting run"}</Detail></Details>
        <section><h3>Agent communications and decisions</h3>{ownExecutions.length ? <div className="request-items">{ownExecutions.map(entry => <article className="request-item" key={entry.id}>
          <strong>{entry.decision}</strong><Details><Detail label="Input summary">{entry.input}</Detail><Detail label="Output summary">{entry.output}</Detail></Details>
          {entry.warning && <p className="text-amber">{entry.warning}</p>}
        </article>)}</div> : <p className="muted">This agent has no recorded demonstration executions.</p>}</section>
      </div>}
    </Modal>
    <Modal open={confirm} onClose={() => setConfirm(false)} title="Reset demonstration swarm?" description="Restore seeded agent activity and clear the current workflow progress.">
      <div className="dialog-body dialog-actions"><Button onClick={() => setConfirm(false)}>Cancel</Button><Button variant="danger" onClick={() => { reset(); setConfirm(false); }}>Reset swarm</Button></div>
    </Modal>
  </>;
}
