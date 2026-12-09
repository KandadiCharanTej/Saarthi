"use client";

import { ArrowUpRight, Crosshair, GitBranch, MapPin, Pencil, Plus, Truck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, DataTable, Detail, Details, Empty, Field, Filter, Modal, PageHeader, Panel, SearchBox, Select } from "@/components/ui/primitives";
import { OperationsMap } from "@/components/maps/operations-map";
import { GpsPanel } from "./gps-panel";
import { layers, mapEntities, routeColors } from "@/components/maps/map-data";
import { assignedOrder, distanceKm, formatDate, formatNumber, formatTime, percent, routeDistance } from "@/lib/operations";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { vehicleStatuses, vehicleTypes } from "@/types/operations";
import type { DeliveryRoute } from "@/types/operations";
import { contains, SummaryStrip, useWorkspaceFocus } from "./shared";

const entityPaths = { incidents: "/disasters", suppliers: "/suppliers", vehicles: "/fleet", routes: "/routes" } as const;

export function MapWorkspace() {
  const scenario = useOperations(state => state.scenario);
  const focus = useWorkspaceFocus("/map");
  const select = useInterface(state => state.select);
  const entities = mapEntities(scenario);
  const selected = entities.find(entry => focus.id === entry.id);
  const path = selected && entityPaths[selected.type as keyof typeof entityPaths];
  return <>
    <PageHeader title="Operations Map" description="Explore simulated emergency zones, infrastructure disruptions, and relief movements across Hyderabad." action={<Badge tone="amber">Simulated operational overlays</Badge>} />
    <div className="map-workspace-grid">
      <Panel title={<><span className="panel-icon sky"><Crosshair size={16} /></span> Hyderabad Operations Sector</>} subtitle="OpenStreetMap basemap · Fictional incident and vehicle data" className="map-panel">
        <OperationsMap mode="full" selectedId={selected?.id} onSelect={entry => focus.open(entry.id)} />
      </Panel>
      <Panel title="Location intelligence" subtitle="Select an overlay to inspect the shared record">
        <div className="map-details">
          {selected ? <><div className="map-detail-title"><MapPin size={20} /><div><h3>{selected.name}</h3><span>{layers.find(layer => layer.id === selected.type)?.label}</span></div></div>
            <div className="inline-actions"><Badge>{selected.status}</Badge><Badge tone={selected.source?.includes("OSRM") ? "teal" : "amber"}>{selected.source ?? "Simulated"}</Badge></div>
            <Details><Detail label="Coordinates"><span className="mono">{selected.location.map(value => value.toFixed(4)).join(", ")}</span></Detail><Detail label="Operational context">{selected.note}</Detail></Details>
            {path && <Link className="button button-secondary" href={path} onClick={() => select(path, selected.id)}>Open linked record <ArrowUpRight size={14} /></Link>}
            <Button variant="ghost" onClick={focus.close}>Clear selection</Button></> :
            <Empty title="Select a map overlay" detail="Use the map controls to search locations or toggle layers." />}
          <div className="map-layer-summary">{layers.map(layer => <div key={layer.id}><i style={{ background: layer.color }} /><span>{layer.label}</span><b>{entities.filter(entity => entity.type === layer.id).length}</b></div>)}</div>
        </div>
      </Panel>
    </div>
  </>;
}

export function Fleet() {
  const scenario = useOperations(state => state.scenario);
  const edit = useInterface(state => state.edit);
  const focus = useWorkspaceFocus("/fleet");
  const select = useInterface(state => state.select);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [mapId, setMapId] = useState<string>();
  const selected = scenario.vehicles.find(entry => entry.id === focus.id);
  const linked = selected ? assignedOrder(scenario, selected.id) : undefined;
  const engaged = scenario.vehicles.filter(entry => ["Assigned", "In transit"].includes(entry.status)).length;
  const shown = scenario.vehicles.filter(vehicle => contains(query, vehicle.id, vehicle.type, vehicle.driver, vehicle.area) &&
    (!type || type === vehicle.type) && (!status || status === vehicle.status));
  return <>
    <PageHeader title="Fleet Management" description="Track vehicle availability, payload capacity, operator assignments, and simulated fleet positions." action={
      <Button variant="primary" onClick={() => edit({ kind: "vehicle" })}><Plus size={16} /> Register vehicle</Button>} />
    <SummaryStrip items={[{ label: "Registered vehicles", value: scenario.vehicles.length }, {
      label: "Available for assignment", value: scenario.vehicles.filter(entry => ["Available", "Delivered"].includes(entry.status)).length,
    }, { label: "Fleet utilisation", value: `${percent(engaged, scenario.vehicles.length)}%`, detail: `${engaged} assigned or in transit` },
    { label: "Breakdowns", value: scenario.vehicles.filter(entry => entry.status === "Breakdown").length }]} />
    <GpsPanel expanded />
    <Panel title={<><span className="panel-icon sky"><Truck size={16} /></span> Fleet positions</>} subtitle="Simulated vehicle positions · Select a marker to open its record" className="map-panel workspace-panel">
      <OperationsMap mode="fleet" selectedId={mapId} onSelect={entry => { setMapId(entry.id); if (entry.type === "vehicles") focus.open(entry.id); }} />
    </Panel>
    <Panel title="Vehicle register">
      <div className="filter-bar"><SearchBox value={query} onChange={setQuery} placeholder="Search vehicle, location, or operator…" />
        <Filter label="All vehicle types" value={type} onChange={setType} values={vehicleTypes} /><Filter label="All statuses" value={status} onChange={setStatus} values={vehicleStatuses} /></div>
      <DataTable headers={["Vehicle ID", "Type / operator", "Capacity", "Current area", "Assigned delivery", "Status", "Last updated"]} empty={!shown.length}>
        {shown.map(vehicle => <tr key={vehicle.id}><td><button type="button" className="record-link mono" onClick={() => { setMapId(vehicle.id); focus.open(vehicle.id); }}>{vehicle.id}</button></td>
          <td><strong>{vehicle.type}</strong><small>{vehicle.driver || "Operator unassigned"}</small></td><td>{formatNumber(vehicle.capacity)} kg</td>
          <td>{vehicle.area}<small>Simulated position</small></td><td className="mono">{assignedOrder(scenario, vehicle.id)?.id ?? "—"}</td>
          <td><Badge dot>{vehicle.status}</Badge></td><td className="mono">{formatDate(vehicle.updated)}<small>{formatTime(vehicle.updated)} IST</small></td></tr>)}
      </DataTable>
    </Panel>
    <Modal open={!!selected} onClose={focus.close} title={selected?.id ?? "Vehicle detail"} description={selected?.type} drawer>
      {selected && <div className="dialog-body detail-body"><div className="inline-actions"><Badge dot>{selected.status}</Badge><Badge tone="amber">Simulated position</Badge></div>
        <Details><Detail label="Payload capacity">{formatNumber(selected.capacity)} kg</Detail><Detail label="Assigned operator">{selected.driver || "Operator unassigned"}</Detail>
          <Detail label="Reported area">{selected.area}</Detail><Detail label="Position"><span className="mono">{selected.location.map(value => value.toFixed(4)).join(", ")}</span></Detail>
          <Detail label="Relief delivery">{linked ? <Link className="record-link mono" href="/operations" onClick={() => select("/operations", linked.id)}>{linked.id}</Link> : "Unassigned"}</Detail>
          <Detail label="Last updated">{formatDate(selected.updated)} · {formatTime(selected.updated)} IST</Detail></Details>
        <div className="dialog-actions"><Button variant="primary" onClick={() => { const id = selected.id; focus.close(); edit({ kind: "vehicle", id }); }}><Pencil size={15} /> Edit vehicle or status</Button></div>
      </div>}
    </Modal>
  </>;
}

export function Routes() {
  const scenario = useOperations(state => state.scenario);
  const calculate = useOperations(state => state.planRoutes);
  const focus = useWorkspaceFocus("/routes");
  const showSimulation = useInterface(state => state.showSimulation);
  const [origin, setOrigin] = useState<string>();
  const [destination, setDestination] = useState<string>();
  const [planning, setPlanning] = useState(false);
  const external = scenario.routes.find(route => route.id === focus.id);
  const supplierId = origin ?? external?.supplierId ?? "SUP-01";
  const campId = destination ?? external?.campId ?? "CAMP-01";
  const alternatives = scenario.routes.filter(route => (!supplierId || route.supplierId === supplierId) && (!campId || route.campId === campId));
  const selected = alternatives.find(route => route.id === focus.id) ?? alternatives[0];
  const originSupplier = scenario.suppliers.find(supplier => supplier.id === supplierId);
  const destinationCamp = scenario.camps.find(camp => camp.id === campId);

  function choose(route: DeliveryRoute) { setOrigin(route.supplierId); setDestination(route.campId); focus.open(route.id); }
  return <>
    <PageHeader title="Route Intelligence" description="Compare demonstration corridors and inspect restrictions before reviewing a relief plan." action={
      <Button onClick={() => showSimulation(true)}><GitBranch size={16} /> Open replanning exercise</Button>} />
    <div className="notice workspace-panel"><MapPin size={17} /> OSRM road estimates and simulated alternatives are checked against exercise closures. Verify field conditions before real travel.</div>
    <Panel title="Corridor comparison" subtitle="Choose a warehouse and relief destination to compare available scenario paths" className="workspace-panel">
      <div className="filter-bar route-filters">
        <Field label="Origin warehouse"><Select value={supplierId} onChange={event => { setOrigin(event.target.value); focus.close(); }}>
          <option value="">All warehouses</option>{scenario.suppliers.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </Select></Field>
        <Field label="Relief destination"><Select value={campId} onChange={event => { setDestination(event.target.value); focus.close(); }}>
          <option value="">All destinations</option>{scenario.camps.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </Select></Field>
        {originSupplier && destinationCamp && <span className="route-direct-distance">{distanceKm(originSupplier.location, destinationCamp.location).toFixed(1)} km straight-line distance</span>}
        <Button className="self-end" variant="primary" disabled={!supplierId || !campId || planning} onClick={async () => {
          setPlanning(true);
          const result = await calculate(supplierId, campId);
          if (result.ok && result.id) focus.open(result.id);
          setPlanning(false);
        }}><GitBranch size={16} /> {planning ? "Calculating…" : "Calculate road routes"}</Button>
      </div>
    </Panel>
    <div className="map-workspace-grid workspace-panel">
      <Panel className="map-panel" title="Route visualisation"><OperationsMap mode="routes" selectedId={selected?.id} routeIds={alternatives.map(route => route.id)}
        onSelect={entry => { const route = scenario.routes.find(candidate => candidate.id === entry.id); if (route) choose(route); }} /></Panel>
      <Panel title="Route options">
        <div className="route-options">{alternatives.map(route => <button key={route.id} type="button" aria-pressed={route.id === selected?.id} onClick={() => choose(route)}>
          <i style={{ background: routeColors[route.status] }} /><span><strong>{route.name}</strong><small>{(route.kilometers ?? routeDistance(route.path)).toFixed(1)} km · {route.minutes} min · {route.source === "external" ? "OSRM" : "Simulated"}</small></span><Badge>{route.status}</Badge>
        </button>)}</div>
        {!selected && <Empty title="No exercise route for this pair" detail="Choose a different corridor or clear the origin and destination filters." />}
        {selected && <div className="map-details route-detail"><Details>
          <Detail label="Restriction">{selected.restriction || "None recorded in scenario"}</Detail><Detail label="Simulated risk"><Badge>{selected.risk}</Badge></Detail>
          <Detail label="Assigned vehicle">{selected.vehicleId ?? "Unassigned"}</Detail><Detail label="Travel estimate">{selected.minutes} min · {selected.source === "external" ? "OSRM road geometry" : "Simulated network"}</Detail>
          <Detail label="Updated">{selected.updated ? `${formatDate(selected.updated)} · ${formatTime(selected.updated)} IST` : "Scenario seed"}</Detail>
        </Details></div>}
      </Panel>
    </div>
    <Panel title="Scenario route register" subtitle="Original, alternative, blocked, and proposed corridors">
      <DataTable headers={["Route", "Status", "Distance", "ETA", "Risk", "Known restriction", "Vehicle"]}>
        {scenario.routes.map(route => <tr key={route.id}><td><button className="record-link" type="button" onClick={() => choose(route)}>{route.name}</button><small className="mono">{route.id}</small></td>
          <td><Badge>{route.status}</Badge></td><td>{(route.kilometers ?? routeDistance(route.path)).toFixed(1)} km</td><td>{route.minutes} min</td><td><Badge>{route.risk}</Badge></td>
          <td>{route.restriction}</td><td className="mono">{route.vehicleId ?? "—"}</td></tr>)}
      </DataTable>
    </Panel>
    <p className="muted mt-2">Road routing by <a href="https://routing.openstreetmap.de/about.html">FOSSGIS / OSRM</a> using OpenStreetMap · <a href="https://www.openstreetmap.org/fixthemap">Report a map issue</a></p>
  </>;
}
