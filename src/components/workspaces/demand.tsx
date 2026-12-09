"use client";

import { ClipboardPlus, Pencil, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, DataTable, Detail, Details, Filter, Modal, PageHeader, Panel, Progress, SearchBox } from "@/components/ui/primitives";
import { formatDate, formatNumber, formatTime, getResource, requestLevels, requestProgress } from "@/lib/operations";
import { assessDemand, rankSuppliers } from "@/lib/planning";
import { useOperations } from "@/store/operations";
import { useInterface } from "@/store/interface";
import { priorities } from "@/types/operations";
import { contains, SummaryStrip, useWorkspaceFocus } from "./shared";

export function Demand() {
  const params = useSearchParams();
  const scenario = useOperations(state => state.scenario);
  const edit = useInterface(state => state.edit);
  const runCoordination = useOperations(state => state.runCoordination);
  const focus = useWorkspaceFocus("/demand");
  const [query, setQuery] = useState("");
  const [priorityFilter, setPriority] = useState<string | null>(null);
  const priority = priorityFilter ?? params.get("priority") ?? "";
  const [status, setStatus] = useState("");
  const requests = scenario.requests.map(request => ({
    ...request, camp: scenario.camps.find(camp => camp.id === request.campId),
    progress: requestProgress(scenario, request.id),
  }));
  const selected = requests.find(entry => entry.id === focus.id);
  const assessment = selected ? assessDemand(scenario, selected) : undefined;
  const [planning, setPlanning] = useState(false);
  const shown = requests.filter(request => contains(query, request.id, request.camp?.name, scenario.regions.find(region => request.camp?.regionId === region.id)?.name, ...request.items.map(item => getResource(item.resource).name)) &&
    (!priority || request.priority === priority) && (!status || request.progress.status === status));
  return <>
    <PageHeader title="Demand Management" description="Review camp-level relief needs, delivered allocations, and critical resource shortages." action={
      <Button variant="primary" onClick={() => edit({ kind: "request" })}><Plus size={16} /> Add relief request</Button>} />
    <SummaryStrip items={[
      { label: "Relief requests", value: requests.length }, { label: "Outstanding critical", value: requests.filter(entry => entry.priority === "Critical" && entry.progress.status !== "Fulfilled").length },
      { label: "Requests with stock gaps", value: requests.filter(entry => entry.progress.shortage > 0).length }, { label: "Fully fulfilled", value: requests.filter(entry => entry.progress.status === "Fulfilled").length },
    ]} />
    <Panel title="Relief request register" subtitle="Stock availability is shared across requests and becomes committed after order approval">
      <div className="filter-bar"><SearchBox value={query} onChange={setQuery} placeholder="Search request, camp, or resource…" />
        <Filter label="All priorities" value={priority} onChange={setPriority} values={priorities} />
        <Filter label="All statuses" value={status} onChange={setStatus} values={["Open", "In progress", "Fulfilled"]} /></div>
      <DataTable headers={["Request", "Relief camp / region", "Resources", "Priority", "Fulfilment", "Stock gap", "Status", "Created"]} empty={!shown.length}>
        {shown.map(request => <tr key={request.id}><td><button className="record-link mono" type="button" onClick={() => focus.open(request.id)}>{request.id}</button></td>
          <td><strong>{request.camp?.name}</strong><small>{scenario.regions.find(region => region.id === request.camp?.regionId)?.name}</small></td>
          <td>{request.items.map(item => <small className="resource-cell" key={item.resource}>{getResource(item.resource).name} · {formatNumber(item.quantity)} {getResource(item.resource).unit}</small>)}</td>
          <td><Badge>{request.priority}</Badge></td><td><div className="table-progress"><Progress label={`${request.id} fulfilment`} value={request.progress.progress} /><span>{request.progress.progress}%</span></div></td>
          <td className={request.progress.shortage ? "text-amber" : "muted"}>{formatNumber(request.progress.shortage)}</td><td><Badge>{request.progress.status}</Badge></td><td className="mono">{formatDate(request.created)}<small>{formatTime(request.created)} IST</small></td></tr>)}
      </DataTable>
    </Panel>
    <Modal open={!!selected} onClose={focus.close} title={selected?.id ?? "Relief request"} description={selected?.camp?.name} drawer>
      {selected && <div className="dialog-body detail-body">
        <div className="inline-actions"><Badge dot>{selected.priority}</Badge><Badge>{selected.progress.status}</Badge>{assessment && <Badge tone="sky">Priority score {assessment.score}/100</Badge>}</div>
        {assessment && <div className="notice"><div><strong>Demand assessment</strong><p>{assessment.explanation}</p><p>Quantity estimates use camp occupancy and configurable scenario planning assumptions.</p></div></div>}
        <Details><Detail label="Incident">{scenario.incidents.find(entry => entry.id === selected.incidentId)?.name}</Detail>
          <Detail label="Region">{scenario.regions.find(region => region.id === selected.camp?.regionId)?.name}</Detail>
          <Detail label="Created">{formatDate(selected.created)} · {formatTime(selected.created)} IST</Detail>
          <Detail label="Delivery deadline">{selected.deadline ? `${formatDate(selected.deadline)} · ${formatTime(selected.deadline)} IST` : "None set"}</Detail>
          <Detail label="Fulfilment">{selected.progress.progress}%<Progress value={selected.progress.progress} label="Delivered percentage" /></Detail></Details>
        <section><h3>Requested resources</h3><div className="request-items">{selected.items.map(item => {
          const resource = getResource(item.resource);
          const row = requestLevels(scenario, selected.id, resource.id);
          const suppliers = rankSuppliers(scenario, selected, resource.id, Math.max(0, row.remaining - row.reserved)).slice(0, 3);
          const estimate = assessment?.rows.find(entry => entry.resource === resource.id)?.planningEstimate;
          return <div className="request-item" key={item.resource}><strong>{resource.name} <span>({resource.unit})</span></strong>
            <Details><Detail label="Required">{formatNumber(row.required)}</Detail><Detail label="Delivered">{formatNumber(row.delivered)}</Detail>
              <Detail label="Reserved">{formatNumber(row.reserved)}</Detail><Detail label="Available stock">{formatNumber(row.available)}</Detail>
              <Detail label="Remaining">{formatNumber(row.remaining)}</Detail><Detail label="Stock shortage"><span className={row.shortage ? "text-amber" : ""}>{formatNumber(row.shortage)}</span></Detail>
              <Detail label="Planning estimate">{estimate === undefined ? "—" : formatNumber(estimate)}</Detail></Details>
            {suppliers.length > 0 && <ul className="plain-list">{suppliers.map(supplier => <li key={supplier.supplierId} title={supplier.reason}>
              <span>{supplier.name}<small className="block">{supplier.kilometers.toFixed(1)} km straight-line · score {supplier.score}</small></span><small>{formatNumber(supplier.available)} available</small>
            </li>)}</ul>}</div>;
        })}</div></section>
        <div className="dialog-actions"><Button disabled={planning || !assessment?.unallocated} onClick={async () => {
          setPlanning(true);
          await runCoordination(selected.incidentId, selected.id);
          setPlanning(false);
        }}>{planning ? "Calculating…" : "Plan allocations"}</Button><Button onClick={() => { const id = selected.id; focus.close(); edit({ kind: "request", id }); }}><Pencil size={15} /> Edit request</Button>
          <Button variant="primary" disabled={selected.progress.status === "Fulfilled"} onClick={() => { const requestId = selected.id; focus.close(); edit({ kind: "order", requestId }); }}><ClipboardPlus size={15} /> Draft order</Button></div>
      </div>}
    </Modal>
  </>;
}
