"use client";

import { AlertTriangle, ArrowUpRight, Crosshair, GitBranch, MapPin, Pencil, Plus, Truck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { layers, mapEntities, routeColors } from "@/components/maps/map-data";
import { OperationsMap } from "@/components/maps/operations-map";
import { Badge, Button, DataTable, Detail, Details, Empty, Field, Filter, HelpHint, Modal, PageHeader, Panel, Progress, SearchBox, Select } from "@/components/ui/primitives";
import { assignedOrder, distanceKm, formatDate, formatNumber, formatTime, getResource, orderContext, percent, routeDistance } from "@/lib/operations";
import { activeTracks } from "@/lib/tracking";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { vehicleStatuses, vehicleTypes, type DeliveryRoute } from "@/types/operations";
import { GpsPanel } from "./gps-panel";
import { PlanComparison } from "./simulation";
import { contains, SummaryStrip, useWorkspaceFocus } from "./shared";

const entityPaths = { incidents: "/emergencies", suppliers: "/suppliers", vehicles: "/fleet", routes: "/routes" } as const;

export function MapWorkspace() {
  const scenario = useOperations(state => state.scenario);
  const focus = useWorkspaceFocus("/map");
  const select = useInterface(state => state.select);
  const entities = mapEntities(scenario);
  const selected = entities.find(entry => focus.id === entry.id);
  const path = selected && entityPaths[selected.type as keyof typeof entityPaths];
  return <>
    <PageHeader title="Routes & Map" description="Inspect affected areas, relief camps, suppliers, vehicles, and road restrictions across Hyderabad." action={<Badge tone="amber">Simulated operational overlays</Badge>} />
    <div className="map-workspace-grid">
      <Panel title={<><span className="panel-icon sky"><Crosshair size={16} /></span> Hyderabad Sector Map</>} subtitle="OpenStreetMap basemap · Simulated emergency overlays" className="map-panel">
        <OperationsMap mode="full" selectedId={selected?.id} onSelect={entry => focus.open(entry.id)} />
      </Panel>
      <Panel title="Selected location details" subtitle="Click any marker or route on the map">
        <div className="map-details">
          {selected ? <>
            <div className="map-detail-title"><MapPin size={20} /><div><h3>{selected.name}</h3><span>{layers.find(layer => layer.id === selected.type)?.label}</span></div></div>
            <div className="inline-actions"><Badge>{selected.status}</Badge><Badge tone={selected.source?.includes("OSRM") ? "teal" : "amber"}>{selected.source ?? "Simulated"}</Badge></div>
            <Details>
              <Detail label="Coordinates"><span className="mono">{selected.location.map(value => value.toFixed(4)).join(", ")}</span></Detail>
              <Detail label="Operational note">{selected.note}</Detail>
            </Details>
            {path && <Link className="button button-secondary" href={path} onClick={() => select(path, selected.id)}>Open full record <ArrowUpRight size={14} /></Link>}
            <Button variant="ghost" onClick={focus.close}>Clear selection</Button>
          </> : <Empty title="Select a map feature" detail="Use the layer toggle or search icon on the map to locate a camp, supplier, vehicle, or route." />}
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
  const [stamp, setStamp] = useState(0);

  const trackingActive = scenario.tracking?.startedAt !== undefined;
  useEffect(() => {
    const syncStamp = () => setStamp(Date.now());
    const init = window.setTimeout(syncStamp, 0);
    const timer = window.setInterval(syncStamp, trackingActive ? 1000 : 5000);
    return () => { window.clearTimeout(init); window.clearInterval(timer); };
  }, [trackingActive]);

  const tracks = stamp ? activeTracks(scenario, stamp) : new Map();
  const selected = scenario.vehicles.find(entry => entry.id === focus.id) ?? scenario.vehicles.find(entry => entry.id === mapId);
  const drawerSelected = scenario.vehicles.find(entry => entry.id === focus.id);
  const linked = selected ? assignedOrder(scenario, selected.id) : undefined;
  const linkedContext = linked ? orderContext(scenario, linked) : undefined;
  const linkedRoute = linked ? scenario.routes.find(r => r.id === linked.routeId) : undefined;
  const linkedTrack = selected ? tracks.get(selected.id) : undefined;

  const engaged = scenario.vehicles.filter(entry => ["Assigned", "In transit"].includes(entry.status)).length;
  const attentionCount = scenario.orders.filter(o => ["Replanning required", "Blocked", "Delayed"].includes(o.status)).length +
    scenario.vehicles.filter(v => v.status === "Breakdown").length;

  const shown = scenario.vehicles.filter(vehicle =>
    contains(query, vehicle.id, vehicle.type, vehicle.driver, vehicle.area)
    && (!type || type === vehicle.type)
    && (!status || status === vehicle.status));

  return <>
    <PageHeader
      title="Fleet & Deliveries"
      description="Monitor available vehicles, cargo assignments, delivery progress, and simulated GPS positions."
      action={<Button variant="primary" onClick={() => edit({ kind: "vehicle" })}><Plus size={15} /> Register vehicle</Button>}
    />

    <SummaryStrip items={[
      { label: "Available vehicles", value: scenario.vehicles.filter(entry => ["Available", "Delivered"].includes(entry.status)).length, detail: `of ${scenario.vehicles.length} total fleet` },
      { label: "Assigned or in transit", value: engaged, detail: `${percent(engaged, scenario.vehicles.length)}% fleet utilisation` },
      { label: "Active deliveries", value: scenario.orders.filter(o => ["Dispatched", "In transit"].includes(o.status)).length, detail: "Simulated GPS tracking" },
      { label: "Requires attention", value: attentionCount, detail: "Breakdowns, delays, or blocked routes" },
    ]} />

    <GpsPanel expanded />

    <div className="map-workspace-grid workspace-panel">
      <Panel
        title={<><span className="panel-icon sky"><Truck size={15} /></span> Live Delivery Tracking Map</>}
        subtitle="Simulated vehicle positions · Click any vehicle marker to inspect its cargo and destination"
        className="map-panel"
      >
        <OperationsMap mode="fleet" selectedId={selected?.id} onSelect={entry => { setMapId(entry.id); if (entry.type === "vehicles") focus.open(entry.id); }} />
      </Panel>

      <Panel title="Selected Vehicle & Delivery" subtitle={selected ? `${selected.id} · ${selected.type}` : "Select a vehicle from the map or list"}>
        <div className="map-details">
          {selected ? <>
            <div className="inline-actions">
              <Badge dot>{selected.status}</Badge>
              <Badge tone="amber">Simulated GPS</Badge>
            </div>
            <Details>
              <Detail label="Capacity & driver">{formatNumber(selected.capacity)} kg · {selected.driver || "Unassigned"}</Detail>
              <Detail label="Current area">{selected.area}</Detail>
              <Detail label="Associated order">{linked ? <Link className="record-link mono" href="/plans" onClick={() => select("/plans", linked.id)}>{linked.id} ({linked.status})</Link> : "No active order"}</Detail>
              <Detail label="Destination">{linkedContext?.camp?.name ?? "—"}</Detail>
              <Detail label="Cargo">{linked ? linked.items.map(i => `${formatNumber(i.quantity)} ${getResource(i.resource).unit} ${getResource(i.resource).name.toLowerCase()}`).join(", ") : "Empty"}</Detail>
              <Detail label="Route">{linkedRoute ? `${linkedRoute.name} (${linkedRoute.minutes} min)` : "—"}</Detail>
              <Detail label="Delivery progress">
                {linked ? <>
                  <Progress value={linkedTrack?.progress ?? linked.progress ?? 0} label="Delivery progress" />
                  <small className="muted">{linkedTrack?.progress ?? linked.progress ?? 0}% complete · ETA {linkedTrack ? `${Math.ceil(linkedTrack.remaining / 60)} min` : `${linked.etaMinutes} min`}</small>
                </> : "—"}
              </Detail>
            </Details>
            <div className="inline-actions">
              {linked && <Link href="/plans" onClick={() => select("/plans", linked.id)} className="button button-primary">Manage order</Link>}
              <Button onClick={() => edit({ kind: "vehicle", id: selected.id })}><Pencil size={14} /> Edit vehicle</Button>
            </div>
          </> : <Empty title="No vehicle selected" detail="Click a vehicle in the map or table below to see its route, cargo, and delivery progress." />}
        </div>
      </Panel>
    </div>

    <Panel title="Vehicle & Delivery Register" subtitle="Availability, cargo orders, destinations, and operational attention flags">
      <div className="filter-bar">
        <SearchBox value={query} onChange={setQuery} placeholder="Search vehicle ID, driver, or area…" />
        <Filter label="All vehicle types" value={type} onChange={setType} values={vehicleTypes} />
        <Filter label="All statuses" value={status} onChange={setStatus} values={vehicleStatuses} />
      </div>
      <DataTable headers={["Vehicle", "Type / Driver", "Capacity", "Cargo & Order", "Destination", "Progress", "Status", ""]} empty={!shown.length}>
        {shown.map(vehicle => {
          const order = assignedOrder(scenario, vehicle.id);
          const ctx = order ? orderContext(scenario, order) : undefined;
          const track = tracks.get(vehicle.id);
          const pct = track?.progress ?? order?.progress ?? (order?.status === "Delivered" ? 100 : 0);
          const needsAttention = vehicle.status === "Breakdown" || (order && ["Blocked", "Replanning required", "Delayed"].includes(order.status));
          return <tr key={vehicle.id}>
            <td><button type="button" className="record-link mono" onClick={() => { setMapId(vehicle.id); focus.open(vehicle.id); }}>{vehicle.id}</button>
              <small>{vehicle.area}</small></td>
            <td><strong>{vehicle.type}</strong><small>{vehicle.driver || "Operator unassigned"}</small></td>
            <td>{formatNumber(vehicle.capacity)} kg</td>
            <td>{order ? <>
              <Link className="record-link mono" href="/plans" onClick={() => select("/plans", order.id)}>{order.id}</Link>
              <small>{order.items.map(i => `${formatNumber(i.quantity)} ${getResource(i.resource).unit} ${getResource(i.resource).name.toLowerCase()}`).join(", ")}</small>
            </> : <span className="muted">Available for assignment</span>}</td>
            <td>{ctx?.camp?.name ?? "—"}</td>
            <td>{order ? <div className="table-progress"><Progress label={`${vehicle.id} progress`} value={pct} /><span>{pct}%</span></div> : "—"}</td>
            <td>
              <Badge dot>{vehicle.status}</Badge>
              {needsAttention && <small className="text-critical">Attention needed</small>}
            </td>
            <td><Button onClick={() => { setMapId(vehicle.id); focus.open(vehicle.id); }}>Inspect</Button></td>
          </tr>;
        })}
      </DataTable>
    </Panel>

    <Modal open={!!drawerSelected} onClose={focus.close} title={drawerSelected?.id ?? "Vehicle detail"} description={drawerSelected?.type} drawer>
      {drawerSelected && <div className="dialog-body detail-body">
        <div className="inline-actions"><Badge dot>{drawerSelected.status}</Badge><Badge tone="amber">Simulated GPS</Badge></div>
        <Details>
          <Detail label="Payload capacity">{formatNumber(drawerSelected.capacity)} kg</Detail>
          <Detail label="Assigned driver">{drawerSelected.driver || "Operator unassigned"}</Detail>
          <Detail label="Reported area">{drawerSelected.area}</Detail>
          <Detail label="Coordinates"><span className="mono">{drawerSelected.location.map(value => value.toFixed(4)).join(", ")}</span></Detail>
          <Detail label="Linked relief order">{linked ? <Link className="record-link mono" href="/plans" onClick={() => { focus.close(); select("/plans", linked.id); }}>{linked.id} ({linked.status})</Link> : "Unassigned"}</Detail>
          <Detail label="Last updated">{formatDate(drawerSelected.updated)} · {formatTime(drawerSelected.updated)} IST</Detail>
        </Details>
        <div className="dialog-actions">
          <Button variant="primary" onClick={() => { const id = drawerSelected.id; focus.close(); edit({ kind: "vehicle", id }); }}><Pencil size={15} /> Edit vehicle or status</Button>
        </div>
      </div>}
    </Modal>
  </>;
}

export function Routes() {
  const scenario = useOperations(state => state.scenario);
  const calculate = useOperations(state => state.planRoutes);
  const focus = useWorkspaceFocus("/routes");
  const [origin, setOrigin] = useState<string>();
  const [destination, setDestination] = useState<string>();
  const [planning, setPlanning] = useState(false);

  const external = scenario.routes.find(route => route.id === focus.id);
  const supplierId = origin ?? external?.supplierId ?? "SUP-01";
  const campId = destination ?? external?.campId ?? "CAMP-01";
  const alternatives = scenario.routes.filter(route => (!supplierId || route.supplierId === supplierId) && (!campId || route.campId === campId));
  const selected = alternatives.find(route => route.id === focus.id) ?? alternatives[0];
  const originSupplier = scenario.suppliers.find(supplier => supplier.id === (selected?.supplierId ?? supplierId));
  const destinationCamp = scenario.camps.find(camp => camp.id === (selected?.campId ?? campId));

  function choose(route: DeliveryRoute) { setOrigin(route.supplierId); setDestination(route.campId); focus.open(route.id); }

  return <>
    <PageHeader
      title="Routes & Map"
      description="Inspect affected areas, relief camps, suppliers, vehicles, delivery corridors, and simulated road restrictions."
      action={<div className="inline-actions">
        <HelpHint label="Live vs. simulated map data" text="The OpenStreetMap/Stadia basemap and OSRM road geometry queries use live map geometry when available. Incidents, camp locations, vehicle GPS, and road restrictions are simulated exercise overlays and are never guaranteed safe for real travel." />
        <Link href="/simulator" className="button button-secondary"><GitBranch size={15} /> Test road blockage</Link>
      </div>}
    />

    <div className="notice warning-notice workspace-panel">
      <AlertTriangle size={17} />
      <div>
        <strong>Route advisory notice</strong>
        <p>OSRM road geometry is checked locally against simulated restrictions, with a simulated network fallback. Routes are operational estimates and are not guaranteed safe without field verification.</p>
      </div>
    </div>

    <Panel title="Find & Compare Delivery Corridors" subtitle="Select a starting supplier and destination camp to calculate road routes or compare alternatives" className="workspace-panel">
      <div className="filter-bar route-filters">
        <Field label="Starting location (Supplier)">
          <Select value={supplierId} onChange={event => { setOrigin(event.target.value); focus.close(); }}>
            <option value="">All suppliers</option>
            {scenario.suppliers.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </Select>
        </Field>
        <Field label="Destination (Relief Camp)">
          <Select value={campId} onChange={event => { setDestination(event.target.value); focus.close(); }}>
            <option value="">All camps</option>
            {scenario.camps.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </Select>
        </Field>
        {originSupplier && destinationCamp && (
          <span className="route-direct-distance">{distanceKm(originSupplier.location, destinationCamp.location).toFixed(1)} km straight-line</span>
        )}
        <Button className="self-end" variant="primary" disabled={!supplierId || !campId || planning} onClick={async () => {
          setPlanning(true);
          const result = await calculate(supplierId, campId);
          if (result.ok && result.id) focus.open(result.id);
          setPlanning(false);
        }}><GitBranch size={15} /> {planning ? "Calculating…" : "Calculate road routes"}</Button>
      </div>
    </Panel>

    <div className="map-workspace-grid workspace-panel">
      <Panel className="map-panel" title="Interactive Operational Map" subtitle="Toggle affected areas, camps, suppliers, vehicles, routes, and road restrictions">
        <OperationsMap mode="full" selectedId={selected?.id} routeIds={alternatives.length ? alternatives.map(route => route.id) : undefined}
          onSelect={entry => { const route = scenario.routes.find(candidate => candidate.id === entry.id); if (route) choose(route); }} />
      </Panel>

      <Panel title="Selected Route & Alternatives" subtitle={`${alternatives.length} corridor ${alternatives.length === 1 ? "option" : "options"} for this pair`}>
        <div className="route-options">
          {alternatives.map(route => <button key={route.id} type="button" aria-pressed={route.id === selected?.id} onClick={() => choose(route)}>
            <i style={{ background: routeColors[route.status] }} />
            <span>
              <strong>{route.name}</strong>
              <small>{(route.kilometers ?? routeDistance(route.path)).toFixed(1)} km · {route.minutes} min · {route.source === "external" ? "OSRM Road Geometry" : "Simulated Network"}</small>
            </span>
            <Badge>{route.status}</Badge>
          </button>)}
        </div>
        {!selected && <Empty title="No corridor selected" detail="Choose a supplier and camp pair above or click Calculate road routes." />}
        {selected && <div className="map-details route-detail">
          <Details>
            <Detail label="Starting location">{originSupplier?.name ?? selected.supplierId}</Detail>
            <Detail label="Destination">{destinationCamp?.name ?? selected.campId}</Detail>
            <Detail label="Estimated distance">{(selected.kilometers ?? routeDistance(selected.path)).toFixed(1)} km</Detail>
            <Detail label="Estimated travel duration">{selected.minutes} min</Detail>
            <Detail label="Known restrictions">{selected.restriction || "None recorded in scenario"}</Detail>
            <Detail label="Alternative availability">{alternatives.filter(r => r.id !== selected.id && r.status !== "Blocked").length} feasible alternative(s)</Detail>
            <Detail label="Assigned vehicle">{selected.vehicleId ?? "Unassigned"}</Detail>
            <Detail label="Route source"><Badge tone={selected.source === "external" ? "teal" : "amber"}>{selected.source === "external" ? "OSRM · OpenStreetMap" : "Simulated Network"}</Badge></Detail>
          </Details>
        </div>}
      </Panel>
    </div>

    {scenario.comparison && (
      <Panel title="Active Replanning Route Comparison" subtitle="Original vs. revised corridor produced after a simulated disruption" className="workspace-panel">
        <div className="panel-content"><PlanComparison comparison={scenario.comparison} /></div>
      </Panel>
    )}

    <Panel title="All Scenario Corridors & Restrictions" subtitle="Select any route to highlight it on the map">
      <DataTable headers={["Route", "Origin → Destination", "Distance", "Est. duration", "Status", "Known restriction", "Vehicle", "Source"]}>
        {scenario.routes.map(route => {
          const sup = scenario.suppliers.find(s => s.id === route.supplierId);
          const cmp = scenario.camps.find(c => c.id === route.campId);
          return <tr key={route.id}>
            <td><button className="record-link" type="button" onClick={() => choose(route)}>{route.name}</button><small className="mono">{route.id}</small></td>
            <td>{sup?.name ?? route.supplierId} → {cmp?.name ?? route.campId}</td>
            <td>{(route.kilometers ?? routeDistance(route.path)).toFixed(1)} km</td>
            <td>{route.minutes} min</td>
            <td><Badge>{route.status}</Badge></td>
            <td>{route.restriction}</td>
            <td className="mono">{route.vehicleId ?? "—"}</td>
            <td><Badge tone={route.source === "external" ? "teal" : "amber"}>{route.source === "external" ? "OSRM" : "Simulated"}</Badge></td>
          </tr>;
        })}
      </DataTable>
    </Panel>
  </>;
}
