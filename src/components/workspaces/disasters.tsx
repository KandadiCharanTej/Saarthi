"use client";

import { WeatherPanel } from "./weather-panel";

import { CloudRain, Crosshair, MapPin, Pencil, Plus, Radio, UsersRound } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Detail, Details, Empty, Filter, Modal, PageHeader, Panel, SearchBox } from "@/components/ui/primitives";
import { formatDate, formatNumber, formatTime } from "@/lib/operations";
import { useOperations } from "@/store/operations";
import { useInterface } from "@/store/interface";
import { incidentTypes, priorities } from "@/types/operations";
import { contains, SummaryStrip, Timeline, useWorkspaceFocus } from "./shared";

export function Disasters() {
  const scenario = useOperations(state => state.scenario);
  const preferences = useOperations(state => state.preferences);
  const update = useOperations(state => state.updatePreferences);
  const notify = useOperations(state => state.notify);
  const edit = useInterface(state => state.edit);
  const focus = useWorkspaceFocus("/disasters");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [severity, setSeverity] = useState("");
  const selected = scenario.incidents.find(entry => entry.id === focus.id);
  const shown = scenario.incidents.filter(entry => contains(query, entry.name, entry.id, entry.risk, ...scenario.regions.filter(region => entry.regionIds.includes(region.id)).map(region => region.name))
    && (!type || type === entry.type) && (!severity || severity === entry.severity));
  const active = scenario.incidents.filter(incident => !["Closed", "Contained"].includes(incident.status));
  const campList = scenario.camps.filter(camp => selected?.regionIds.includes(camp.regionId));
  const timeline = scenario.events.filter(event => event.entityId === selected?.id);
  return <>
    <PageHeader title="Disaster Intelligence" description="Monitor incidents, affected areas, infrastructure disruptions, and response priorities."
      action={<><Button onClick={() => edit({ kind: "region" })}><Plus size={16} /> Add region</Button>
        <Button variant="primary" onClick={() => edit({ kind: "incident" })}><Plus size={16} /> Create Emergency</Button></>} />
    <WeatherPanel expanded />
    <SummaryStrip items={[{ label: "Active incidents", value: active.length }, { label: "Critical incidents", value: active.filter(entry => entry.severity === "Critical").length }, {
      label: "Affected regions", value: new Set(active.flatMap(entry => entry.regionIds)).size,
    }, { label: "Weather source", value: "Simulated", detail: "Scenario bulletins" }]} />
    <Panel title="Incident register" subtitle="Hyderabad regional response">
      <div className="filter-bar"><SearchBox value={query} onChange={setQuery} placeholder="Search incident or region…" />
        <Filter label="All disaster types" value={type} onChange={setType} values={incidentTypes} />
        <Filter label="All severities" value={severity} onChange={setSeverity} values={priorities} /></div>
      <div className="incident-grid">{shown.map(entry => <article key={entry.id} className="incident-card">
        <div className="incident-card-top"><span className="metric-icon red"><CloudRain size={20} /></span><Badge dot>{entry.severity}</Badge></div>
        <span className="mono eyebrow">{entry.id} · {entry.type}</span><h2>{entry.name}</h2>
        <p>{entry.risk || "No risk indicators recorded."}</p>
        <div className="incident-meta"><span><UsersRound size={15} /> {formatNumber(entry.population)} affected</span><span><MapPin size={15} /> {entry.regionIds.length} regions</span></div>
        <div className="incident-card-bottom"><Badge dot>{entry.status}</Badge><Button onClick={() => focus.open(entry.id)}>View details</Button></div>
      </article>)}</div>
      {!shown.length && <Empty />}
    </Panel>
    <Modal open={!!selected} onClose={focus.close} title={selected?.name ?? "Incident detail"} description={selected?.id} drawer>
      {selected && <div className="dialog-body detail-body">
        <div className="inline-actions"><Badge dot>{selected.severity}</Badge><Badge dot>{selected.status}</Badge><Badge tone="amber">Simulated weather</Badge></div>
        <Details><Detail label="Disaster type">{selected.type}</Detail><Detail label="Estimated affected population">{formatNumber(selected.population)}</Detail>
          <Detail label="Geographic location"><span className="mono">{selected.location.map(coord => coord.toFixed(4)).join(", ")}</span></Detail>
          <Detail label="Last updated">{formatDate(selected.updated)} · {formatTime(selected.updated)} IST</Detail>
          <Detail label="Affected regions">{scenario.regions.filter(region => selected.regionIds.includes(region.id)).map(region => region.name).join(", ") || "No regions selected"}</Detail>
          <Detail label="Weather conditions">{selected.weather || "No bulletin recorded"}</Detail>
          <Detail label="Risk indicators">{selected.risk || "No risks recorded"}</Detail>
          <Detail label="Infrastructure disruptions">{selected.infrastructure || "No disruptions recorded"}</Detail></Details>
        <div className="notice"><Radio size={17} /><div><strong>Recommended response priority</strong><p>{selected.recommendation || "No recommendation recorded"}</p></div></div>
        <section><h3>Affected relief camps</h3><ul className="plain-list">{campList.map(camp => <li key={camp.id}>
          <button type="button" className="record-link" onClick={() => { focus.close(); edit({ kind: "camp", id: camp.id }); }}>{camp.name}</button>
          <small>{formatNumber(camp.occupancy ?? 0)} / {formatNumber(camp.capacity)} · {camp.access ?? "Open"}</small></li>)}</ul>
          {!campList.length && <p className="muted">No linked camps.</p>}
          <Button disabled={!selected.regionIds.length} onClick={() => { focus.close(); edit({ kind: "camp", incidentId: selected.id }); }}><Plus size={15} /> Add relief camp</Button></section>
        <section><h3>Incident timeline</h3><Timeline events={timeline.length ? [...timeline].reverse() : [{ id: selected.id, title: selected.status, detail: "Latest scenario incident update", time: selected.updated, severity: selected.severity }]} /></section>
        <div className="dialog-actions">
          <Button disabled={preferences.operationId === selected.id} onClick={() => { update({ operationId: selected.id }); notify("Active operation updated"); }}><Crosshair size={15} /> Set active operation</Button>
          <Button variant="primary" onClick={() => { const id = selected.id; focus.close(); edit({ kind: "incident", id }); }}><Pencil size={15} /> Edit incident</Button>
        </div>
      </div>}
    </Modal>
  </>;
}
