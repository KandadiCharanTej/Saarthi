"use client";

import { ClipboardPlus, Compass, Pencil, Plus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, DataTable, Detail, Details, Filter, HelpHint, Modal, PageHeader, Panel, Progress, SearchBox } from "@/components/ui/primitives";
import { formatDate, formatNumber, formatTime, getResource, requestLevels, requestProgress } from "@/lib/operations";
import { assessDemand, rankSuppliers } from "@/lib/planning";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { priorities } from "@/types/operations";
import { contains, SummaryStrip, useWorkspaceFocus } from "./shared";

export function Demand() {
  const params = useSearchParams();
  const router = useRouter();
  const scenario = useOperations(state => state.scenario);
  const edit = useInterface(state => state.edit);
  const runCoordination = useOperations(state => state.runCoordination);
  const notify = useOperations(state => state.notify);
  const focus = useWorkspaceFocus("/requests");
  const legacyFocus = useWorkspaceFocus("/demand");
  const focusedId = focus.id ?? legacyFocus.id;

  const [query, setQuery] = useState("");
  const [priorityFilter, setPriority] = useState<string | null>(null);
  const priority = priorityFilter ?? params.get("priority") ?? "";
  const [status, setStatus] = useState("");
  const [planning, setPlanning] = useState(false);

  const requests = scenario.requests.map(request => {
    const camp = scenario.camps.find(c => c.id === request.campId);
    const progress = requestProgress(scenario, request.id);
    const primary = request.items[0];
    const res = primary ? getResource(primary.resource) : undefined;
    const allocated = progress.delivered + progress.reserved;
    const missing = Math.max(0, progress.required - allocated);
    const summaryText = `${camp?.name ?? request.campId} needs ${formatNumber(progress.required)} ${res?.unit ?? "units"} ${res?.name.toLowerCase() ?? "supplies"}. ${formatNumber(allocated)} allocated. ${formatNumber(missing)} still required.`;
    return { ...request, camp, progress, summaryText, missing };
  });

  const selected = requests.find(entry => entry.id === focusedId);
  const assessment = selected ? assessDemand(scenario, selected) : undefined;
  const shown = requests.filter(request =>
    contains(query, request.id, request.camp?.name, scenario.regions.find(region => request.camp?.regionId === region.id)?.name, ...request.items.map(item => getResource(item.resource).name))
    && (!priority || request.priority === priority)
    && (!status || request.progress.status === status));

  function closeModal() {
    focus.close();
    legacyFocus.close();
  }

  return <>
    <PageHeader
      title="Relief Requests"
      description="See what each relief camp needs, how much has been allocated or delivered, and where supply shortages remain."
      action={<>
        <HelpHint label="How requests affect the plan" text="Adding or editing a relief request immediately updates camp demand totals and triggers priority recalculation when you generate or update a response plan." />
        <Button variant="primary" onClick={() => edit({ kind: "request" })}><Plus size={15} /> Add relief request</Button>
      </>}
    />

    <SummaryStrip items={[
      { label: "Total requests", value: requests.length },
      { label: "Critical unmet", value: requests.filter(entry => entry.priority === "Critical" && entry.progress.status !== "Fulfilled").length, detail: "Highest response urgency" },
      { label: "Requests with stock gaps", value: requests.filter(entry => entry.progress.shortage > 0).length, detail: "Exceeds available supplier stock" },
      { label: "Fulfilled", value: requests.filter(entry => entry.progress.status === "Fulfilled").length, detail: "Delivered to camp" },
    ]} />

    <Panel title="Camp Requirements" subtitle="Plain-language summary of needed, allocated, delivered, and remaining supplies">
      <div className="filter-bar" data-tour="requests-table">
        <SearchBox value={query} onChange={setQuery} placeholder="Search camp, neighbourhood, or supply…" />
        <Filter label="All priorities" value={priority} onChange={setPriority} values={priorities} />
        <Filter label="All statuses" value={status} onChange={setStatus} values={["Open", "In progress", "Fulfilled"]} />
      </div>
      <DataTable headers={["Request", "Requirement summary", "Priority", "Delivered", "Still needed", "Stock gap", "Status", ""]} empty={!shown.length}>
        {shown.map(request => <tr key={request.id}>
          <td><button className="record-link mono" type="button" onClick={() => focus.open(request.id)}>{request.id}</button>
            <small>{formatDate(request.created)} · {formatTime(request.created)} IST</small></td>
          <td>
            <strong>{request.camp?.name}</strong>
            <small>{request.summaryText}</small>
          </td>
          <td><Badge>{request.priority}</Badge></td>
          <td><div className="table-progress"><Progress label={`${request.id} delivered`} value={request.progress.progress} /><span>{request.progress.progress}%</span></div></td>
          <td>{formatNumber(request.missing)} units</td>
          <td className={request.progress.shortage ? "text-amber" : "muted"}>{request.progress.shortage ? `${formatNumber(request.progress.shortage)} short` : "Covered"}</td>
          <td><Badge>{request.progress.status}</Badge></td>
          <td><Button onClick={() => focus.open(request.id)}>Details</Button></td>
        </tr>)}
      </DataTable>
    </Panel>

    <Modal open={!!selected} onClose={closeModal} title={`${selected?.camp?.name ?? "Relief request"} · ${selected?.id ?? ""}`} description="Requirement breakdown, available suppliers, and AI allocation options" drawer>
      {selected && <div className="dialog-body detail-body">
        <div className="inline-actions">
          <Badge dot>{selected.priority}</Badge>
          <Badge>{selected.progress.status}</Badge>
          {assessment && <Badge tone="sky">Urgency {assessment.score}/100</Badge>}
        </div>

        <p className="plan-sentence">{selected.summaryText}</p>

        {assessment && <div className="notice">
          <div>
            <strong>Why this request has {selected.priority.toLowerCase()} urgency</strong>
            <p>{selected.progress.shortage > 0
              ? `${formatNumber(selected.progress.shortage)} units exceed currently available warehouse stock across eligible suppliers.`
              : "Eligible suppliers currently hold enough available stock to fulfil remaining quantities once planned and approved."}
            </p>
            <details style={{ marginTop: 6 }}>
              <summary style={{ cursor: "pointer", fontSize: 12, color: "var(--info)", fontWeight: 550 }}>View technical urgency calculation</summary>
              <p style={{ marginTop: 4, fontSize: 12 }}>{assessment.explanation}</p>
            </details>
          </div>
        </div>}

        <Details>
          <Detail label="Emergency">{scenario.incidents.find(entry => entry.id === selected.incidentId)?.name}</Detail>
          <Detail label="Area">{scenario.regions.find(region => region.id === selected.camp?.regionId)?.name}</Detail>
          <Detail label="Created">{formatDate(selected.created)} · {formatTime(selected.created)} IST</Detail>
          <Detail label="Required by">{selected.deadline ? `${formatDate(selected.deadline)} · ${formatTime(selected.deadline)} IST` : "No strict deadline set"}</Detail>
          <Detail label="Delivery progress">{selected.progress.progress}% delivered<Progress value={selected.progress.progress} label="Delivered percentage" /></Detail>
        </Details>

        <section>
          <h3>Supply breakdown & eligible suppliers</h3>
          <div className="request-items">{selected.items.map(item => {
            const resource = getResource(item.resource);
            const row = requestLevels(scenario, selected.id, resource.id);
            const suppliers = rankSuppliers(scenario, selected, resource.id, Math.max(0, row.remaining - row.reserved)).slice(0, 3);
            return <div className="request-item" key={item.resource}>
              <strong>{resource.name} <span>({resource.unit})</span></strong>
              <Details>
                <Detail label="Required">{formatNumber(row.required)}</Detail>
                <Detail label="Allocated (reserved)">{formatNumber(row.reserved)}</Detail>
                <Detail label="Delivered">{formatNumber(row.delivered)}</Detail>
                <Detail label="Still needed">{formatNumber(Math.max(0, row.remaining - row.reserved))}</Detail>
                <Detail label="Available across suppliers">{formatNumber(row.available)}</Detail>
                <Detail label="Supply gap"><span className={row.shortage ? "text-amber" : ""}>{formatNumber(row.shortage)}</span></Detail>
              </Details>
              {suppliers.length > 0 && <>
                <p style={{ fontWeight: 600, fontSize: 12, color: "var(--secondary)" }}>Recommended suppliers:</p>
                <ul className="plain-list">{suppliers.map(supplier => <li key={supplier.supplierId}>
                  <span>{supplier.name}<small className="block">Can provide {formatNumber(supplier.quantity)} {resource.unit} · {supplier.kilometers.toFixed(1)} km away</small></span>
                  <small>{formatNumber(supplier.available)} available</small>
                </li>)}</ul>
              </>}
            </div>;
          })}</div>
        </section>

        <div className="dialog-actions">
          <Button onClick={() => { const id = selected.id; closeModal(); edit({ kind: "request", id }); }}><Pencil size={15} /> Edit request</Button>
          <Button disabled={planning || !assessment?.unallocated} onClick={async () => {
            setPlanning(true);
            const res = await runCoordination(selected.incidentId, selected.id);
            setPlanning(false);
            if (res.ok) { notify(res.message); closeModal(); router.push("/plans"); }
          }}><Compass size={15} /> {planning ? "Generating…" : "Request AI Allocation"}</Button>
          <Button variant="primary" disabled={selected.progress.status === "Fulfilled"} onClick={() => { const requestId = selected.id; closeModal(); edit({ kind: "order", requestId }); }}>
            <ClipboardPlus size={15} /> Draft manual order
          </Button>
        </div>
      </div>}
    </Modal>
  </>;
}
