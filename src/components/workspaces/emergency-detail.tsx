"use client";

import { Pencil, Plus, Radio, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, DataTable, Detail, Details, HelpHint, Panel, TabBar, WorkflowStepper } from "@/components/ui/primitives";
import { formatDate, formatNumber, formatTime, getResource, orderContext, requestProgress } from "@/lib/operations";
import { getOperationWorkflow } from "@/lib/workflow-stage";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import type { EmergencyIncident, Scenario } from "@/types/operations";
import { Timeline } from "./shared";

export type EmergencyTab = "Situation" | "Requirements" | "Response Plan" | "Deliveries" | "Activity";

export function EmergencyWorkspacePanel({ selected, scenario }: { selected: EmergencyIncident; scenario: Scenario }) {
  const router = useRouter();
  const runSwarm = useOperations(state => state.runSwarm);
  const edit = useInterface(state => state.edit);
  const select = useInterface(state => state.select);
  const [tab, setTab] = useState<EmergencyTab>("Situation");
  const [planning, setPlanning] = useState(false);

  const selectedWorkflow = getOperationWorkflow(scenario, selected.id);
  const selectedRegions = scenario.regions.filter(region => selected.regionIds.includes(region.id));
  const selectedCamps = scenario.camps.filter(camp => selected.regionIds.includes(camp.regionId));
  const selectedRequests = scenario.requests.filter(req => req.incidentId === selected.id);
  const selectedRequestIds = new Set(selectedRequests.map(req => req.id));
  const selectedOrders = scenario.orders.filter(order => selectedRequestIds.has(order.requestId));
  const selectedDeliveries = selectedOrders.filter(order => ["Dispatched", "In transit", "Delayed", "Replanning required", "Blocked", "Delivered"].includes(order.status));
  const selectedTimeline = scenario.events.filter(event => event.entityId === selected.id || selectedOrders.some(o => o.id === event.entityId));

  return <Panel
    className="workspace-panel"
    title={<><Radio size={17} /> {selected.name} <Badge dot>{selected.status}</Badge></>}
    subtitle={`Focused emergency workspace · ${selectedRegions.map(r => r.name).join(", ") || "No regions linked"}`}
    action={<div className="inline-actions">
      <TabBar<EmergencyTab>
        label="Emergency management tabs"
        values={["Situation", "Requirements", "Response Plan", "Deliveries", "Activity"]}
        value={tab}
        onChange={setTab}
      />
    </div>}
  >
    <div className="panel-content workspace-stack">
      <WorkflowStepper stages={selectedWorkflow.stages} title={`Workflow progress for ${selected.name}`} activeHint={selectedWorkflow.nextAction.explanation} />

      {tab === "Situation" && <>
        <Details>
          <Detail label="Emergency type">{selected.type}</Detail>
          <Detail label="Severity & status">{selected.severity} · {selected.status}</Detail>
          <Detail label="Estimated affected population">{formatNumber(selected.population)} people</Detail>
          <Detail label="Last updated">{formatDate(selected.updated)} · {formatTime(selected.updated)} IST</Detail>
          <Detail label="Affected areas">{selectedRegions.map(r => `${r.name} (${r.severity})`).join(", ") || "None linked"}</Detail>
          <Detail label="Weather outlook">{selected.weather || "No bulletin recorded"}</Detail>
          <Detail label="Key risks">{selected.risk || "None recorded"}</Detail>
          <Detail label="Infrastructure impact">{selected.infrastructure || "None recorded"}</Detail>
        </Details>
        <div className="notice">
          <Radio size={17} />
          <div>
            <strong>Recommended next step: {selectedWorkflow.nextAction.label}</strong>
            <p>{selected.recommendation || selectedWorkflow.nextAction.explanation}</p>
          </div>
        </div>
        <section>
          <div className="inline-actions" style={{ justifyContent: "space-between", marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>Affected relief camps ({selectedCamps.length})</h3>
            <Button disabled={!selected.regionIds.length} onClick={() => edit({ kind: "camp", incidentId: selected.id })}><Plus size={14} /> Add relief camp</Button>
          </div>
          {selectedCamps.length ? <DataTable caption="Relief camps linked to selected emergency" headers={["Camp", "Area", "Occupancy / capacity", "Access", ""]}>
            {selectedCamps.map(camp => <tr key={camp.id}>
              <td><strong>{camp.name}</strong><small className="mono">{camp.id}</small></td>
              <td>{scenario.regions.find(r => r.id === camp.regionId)?.name}</td>
              <td>{formatNumber(camp.occupancy ?? 0)} / {formatNumber(camp.capacity)}</td>
              <td><Badge>{camp.access ?? "Open"}</Badge></td>
              <td><Button onClick={() => edit({ kind: "camp", id: camp.id })}>Edit camp</Button></td>
            </tr>)}
          </DataTable> : <p className="muted">No relief camps linked to this emergency yet.</p>}
        </section>
        <div className="inline-actions">
          <Button onClick={() => edit({ kind: "incident", id: selected.id })}><Pencil size={15} /> Edit emergency details</Button>
          <Button variant="primary" disabled={planning} onClick={async () => {
            setPlanning(true);
            await runSwarm(selected.id);
            setPlanning(false);
            router.push("/ai");
          }}><Zap size={15} /> {planning ? "Starting AI…" : "Generate AI Response Plan"}</Button>
          <HelpHint text="Runs the 7 AI specialists against this emergency's open requirements, stock, fleet, and road restrictions." />
        </div>
      </>}

      {tab === "Requirements" && <>
        <div className="inline-actions" style={{ justifyContent: "space-between" }}>
          <p className="muted" style={{ margin: 0 }}>Essential supplies needed by relief camps in this emergency.</p>
          <div className="inline-actions">
            <Button variant="primary" onClick={() => edit({ kind: "request" })}><Plus size={15} /> Add relief request</Button>
            <Link href="/requests" className="button button-secondary">Open Relief Requests</Link>
          </div>
        </div>
        <DataTable caption="Relief requests for selected emergency" headers={["Request", "Relief camp", "Needed supplies", "Progress", "Priority", ""]} empty={!selectedRequests.length}>
          {selectedRequests.map(req => {
            const camp = scenario.camps.find(c => c.id === req.campId);
            const prog = requestProgress(scenario, req.id);
            return <tr key={req.id}>
              <td className="mono">{req.id}</td>
              <td><strong>{camp?.name ?? req.campId}</strong></td>
              <td>{req.items.map(item => {
                const res = getResource(item.resource);
                return <small className="resource-cell" key={item.resource}>{res.name}: {formatNumber(item.quantity)} {res.unit}</small>;
              })}</td>
              <td>{formatNumber(prog.delivered)} delivered · {formatNumber(prog.reserved)} allocated · {formatNumber(Math.max(0, prog.required - prog.delivered - prog.reserved))} remaining</td>
              <td><Badge>{req.priority}</Badge></td>
              <td><Button onClick={() => { select("/requests", req.id); router.push("/requests"); }}>Inspect</Button></td>
            </tr>;
          })}
        </DataTable>
      </>}

      {tab === "Response Plan" && <>
        <div className="inline-actions" style={{ justifyContent: "space-between" }}>
          <p className="muted" style={{ margin: 0 }}>Proposed and active relief orders generated for {selected.name}.</p>
          <div className="inline-actions">
            <Button onClick={async () => { setPlanning(true); await runSwarm(selected.id); setPlanning(false); router.push("/ai"); }} disabled={planning}>
              <Zap size={15} /> {planning ? "Running AI…" : "Run AI Planning"}
            </Button>
            <Link href="/plans" className="button button-primary">Open Response Plans</Link>
          </div>
        </div>
        <DataTable caption="Response plan orders for selected emergency" headers={["Order", "Camp", "Supplier", "Vehicle", "Status", ""]} empty={!selectedOrders.length}>
          {selectedOrders.map(order => {
            const ctx = orderContext(scenario, order);
            return <tr key={order.id}>
              <td className="mono">{order.id}</td>
              <td><strong>{ctx.camp?.name}</strong></td>
              <td>{ctx.supplier?.name}</td>
              <td className="mono">{order.vehicleId ?? order.suggestedVehicleId ?? "Unassigned"}</td>
              <td><Badge dot>{order.status}</Badge></td>
              <td><Button onClick={() => { select("/plans", order.id); router.push("/plans"); }}>Review</Button></td>
            </tr>;
          })}
        </DataTable>
      </>}

      {tab === "Deliveries" && <>
        <div className="inline-actions" style={{ justifyContent: "space-between" }}>
          <p className="muted" style={{ margin: 0 }}>Dispatched and completed deliveries for this emergency.</p>
          <Link href="/fleet" className="button button-secondary">Open Fleet &amp; Deliveries</Link>
        </div>
        <DataTable caption="Active and completed deliveries for selected emergency" headers={["Order", "Vehicle", "Destination", "ETA", "Status", ""]} empty={!selectedDeliveries.length}>
          {selectedDeliveries.map(order => {
            const ctx = orderContext(scenario, order);
            return <tr key={order.id}>
              <td className="mono">{order.id}</td>
              <td className="mono">{order.vehicleId ?? "—"}</td>
              <td><strong>{ctx.camp?.name}</strong></td>
              <td>{order.etaMinutes} min</td>
              <td><Badge dot>{order.status}</Badge></td>
              <td><Button onClick={() => { select("/plans", order.id); router.push("/plans"); }}>Manage</Button></td>
            </tr>;
          })}
        </DataTable>
      </>}

      {tab === "Activity" && <Timeline events={selectedTimeline.slice(0, 20)} />}
    </div>
  </Panel>;
}
