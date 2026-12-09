"use client";

import { AlertTriangle, GitBranch } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { routeColors } from "@/components/maps/map-data";
import { OperationsMap } from "@/components/maps/operations-map";
import { Badge, Button, DataTable, Detail, Details, Empty, Field, HelpHint, PageHeader, Panel, Select } from "@/components/ui/primitives";
import { distanceKm, formatDate, formatTime, routeDistance } from "@/lib/operations";
import { useOperations } from "@/store/operations";
import type { DeliveryRoute } from "@/types/operations";
import { PlanComparison } from "./simulation";
import { useWorkspaceFocus } from "./shared";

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
            <Detail label="Updated">{selected.updated ? `${formatDate(selected.updated)} · ${formatTime(selected.updated)} IST` : "Scenario seed"}</Detail>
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
      <DataTable caption="Scenario delivery routes and road restrictions" headers={["Route", "Origin → Destination", "Distance", "Est. duration", "Status", "Known restriction", "Vehicle", "Source"]}>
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
