"use client";

import { CheckCircle2, CloudRain, Crosshair, ListChecks, MapPin, Pencil, Plus, Truck, UsersRound } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Detail, Details, Empty, Filter, Modal, PageHeader, Panel, SearchBox } from "@/components/ui/primitives";
import { formatDate, formatNumber, formatTime } from "@/lib/operations";
import { getOperationWorkflow } from "@/lib/workflow-stage";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { incidentTypes, priorities } from "@/types/operations";
import { EmergencyWorkspacePanel } from "./emergency-detail";
import { contains, SummaryStrip, useWorkspaceFocus } from "./shared";
import { WeatherPanel } from "./weather-panel";

export function Disasters() {
  const scenario = useOperations(state => state.scenario);
  const preferences = useOperations(state => state.preferences);
  const update = useOperations(state => state.updatePreferences);
  const notify = useOperations(state => state.notify);
  const edit = useInterface(state => state.edit);
  const focus = useWorkspaceFocus("/emergencies");
  const legacyFocus = useWorkspaceFocus("/disasters");
  const focusedId = focus.id ?? legacyFocus.id;

  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [severity, setSeverity] = useState("");

  const selected = scenario.incidents.find(entry => entry.id === (focusedId ?? preferences.operationId)) ?? scenario.incidents[0];
  const drawerIncident = scenario.incidents.find(entry => entry.id === focusedId);

  const shown = scenario.incidents.filter(entry =>
    contains(query, entry.name, entry.id, entry.risk, ...scenario.regions.filter(region => entry.regionIds.includes(region.id)).map(region => region.name))
    && (!type || type === entry.type)
    && (!severity || severity === entry.severity));

  const active = scenario.incidents.filter(incident => !["Closed", "Contained"].includes(incident.status));
  const selectedWorkflow = selected ? getOperationWorkflow(scenario, selected.id) : undefined;

  function openIncident(id: string) {
    update({ operationId: id });
    focus.open(id);
  }

  function closeModal() {
    focus.close();
    legacyFocus.close();
  }

  return <>
    <PageHeader
      title="Active Emergencies"
      description="Manage emergency incidents, affected areas, relief requirements, and end-to-end response execution from one place."
      action={<>
        <Button onClick={() => edit({ kind: "region" })}><Plus size={15} /> Add affected area</Button>
        <Button variant="primary" title="Create a new emergency incident with location, severity, and affected areas" onClick={() => edit({ kind: "incident" })}><Plus size={15} /> Create New Emergency</Button>
      </>}
    />

    <SummaryStrip items={[
      { label: "Active emergencies", value: active.length, detail: `${active.filter(e => e.severity === "Critical").length} critical severity` },
      { label: "Affected areas", value: new Set(active.flatMap(e => e.regionIds)).size, detail: `${scenario.camps.length} relief camps` },
      { label: "Selected operation stage", value: selectedWorkflow ? `Stage ${selectedWorkflow.currentStage.number}` : "—", detail: selectedWorkflow?.currentStage.label },
      { label: "People requiring help", value: formatNumber(selected?.population ?? 0), detail: selected?.name },
    ]} />

    <Panel title="Emergency Incidents" subtitle="Select any emergency to manage its situation, requirements, response plan, and deliveries" className="workspace-panel">
      <div className="filter-bar">
        <SearchBox value={query} onChange={setQuery} placeholder="Search emergency or neighbourhood…" />
        <Filter label="All emergency types" value={type} onChange={setType} values={incidentTypes} />
        <Filter label="All severities" value={severity} onChange={setSeverity} values={priorities} />
      </div>
      <div className="incident-grid" data-tour="incident-register">
        {shown.map(entry => {
          const wf = getOperationWorkflow(scenario, entry.id);
          const isCurrent = entry.id === selected?.id;
          return <article key={entry.id} className={`incident-card ${isCurrent ? "is-active" : ""}`}>
            <div className="incident-card-top">
              <div className="inline-actions">
                <span className="metric-icon red"><CloudRain size={18} /></span>
                <Badge dot>{entry.severity}</Badge>
              </div>
              <Badge tone="sky">Stage {wf.currentStage.number}: {wf.currentStage.label}</Badge>
            </div>
            <span className="mono eyebrow">{entry.id} · {entry.type}</span>
            <h3>{entry.name}</h3>
            <p>{entry.risk || "No risk indicators recorded."}</p>
            <div className="incident-meta">
              <span><UsersRound size={14} /> {formatNumber(entry.population)} affected</span>
              <span><MapPin size={14} /> {entry.regionIds.length} {entry.regionIds.length === 1 ? "area" : "areas"}</span>
              <span><ListChecks size={14} /> {wf.stats.openRequests} open requests</span>
              <span><Truck size={14} /> {wf.stats.inTransit} in transit</span>
            </div>
            <div className="incident-card-bottom">
              <Badge dot>{entry.status}</Badge>
              <div className="inline-actions">
                {preferences.operationId !== entry.id && (
                  <Button variant="ghost" onClick={() => { update({ operationId: entry.id }); notify(`Active emergency switched to ${entry.name}`); }}>
                    Set active
                  </Button>
                )}
                <Button variant={isCurrent ? "primary" : "secondary"} onClick={() => openIncident(entry.id)}>
                  {isCurrent ? "Manage" : "Open workspace"}
                </Button>
              </div>
            </div>
          </article>;
        })}
      </div>
      {!shown.length && <Empty />}
    </Panel>

    {selected && <EmergencyWorkspacePanel selected={selected} scenario={scenario} />}

    <WeatherPanel expanded />

    <Modal open={!!drawerIncident} onClose={closeModal} title={drawerIncident?.name ?? "Emergency details"} description={`${drawerIncident?.id ?? ""} · ${drawerIncident?.type ?? ""}`} drawer>
      {drawerIncident && <div className="dialog-body detail-body">
        <div className="inline-actions"><Badge dot>{drawerIncident.severity}</Badge><Badge dot>{drawerIncident.status}</Badge><Badge tone="amber">Simulated exercise</Badge></div>
        <Details>
          <Detail label="Affected population">{formatNumber(drawerIncident.population)}</Detail>
          <Detail label="Coordinates"><span className="mono">{drawerIncident.location.map(c => c.toFixed(4)).join(", ")}</span></Detail>
          <Detail label="Regions">{scenario.regions.filter(r => drawerIncident.regionIds.includes(r.id)).map(r => r.name).join(", ") || "None"}</Detail>
          <Detail label="Last updated">{formatDate(drawerIncident.updated)} · {formatTime(drawerIncident.updated)} IST</Detail>
          <Detail label="Weather">{drawerIncident.weather || "—"}</Detail>
          <Detail label="Risk">{drawerIncident.risk || "—"}</Detail>
        </Details>
        <div className="dialog-actions">
          <Button disabled={preferences.operationId === drawerIncident.id} onClick={() => { update({ operationId: drawerIncident.id }); notify("Active emergency updated"); }}>
            <Crosshair size={15} /> Set active operation
          </Button>
          <Button onClick={() => { const id = drawerIncident.id; closeModal(); edit({ kind: "incident", id }); }}>
            <Pencil size={15} /> Edit emergency
          </Button>
          <Button variant="primary" onClick={closeModal}><CheckCircle2 size={15} /> Done</Button>
        </div>
      </div>}
    </Modal>
  </>;
}
