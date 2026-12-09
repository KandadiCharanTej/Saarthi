"use client";

import { Pencil, Plus, Truck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { OperationsMap } from "@/components/maps/operations-map";
import { Badge, Button, DataTable, Detail, Details, Empty, Filter, Modal, PageHeader, Panel, Progress, SearchBox } from "@/components/ui/primitives";
import { assignedOrder, formatDate, formatNumber, formatTime, getResource, orderContext, percent } from "@/lib/operations";
import { activeTracks } from "@/lib/tracking";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { vehicleStatuses, vehicleTypes, type Scenario, type Vehicle } from "@/types/operations";
import { GpsPanel } from "./gps-panel";
import { contains, SummaryStrip, useWorkspaceFocus } from "./shared";

function VehicleDetailPanel({ selected, scenario, tracks, onEdit }: {
  selected?: Vehicle;
  scenario: Scenario;
  tracks: ReturnType<typeof activeTracks>;
  onEdit: (id: string) => void;
}) {
  const select = useInterface(state => state.select);
  const linked = selected ? assignedOrder(scenario, selected.id) : undefined;
  const linkedContext = linked ? orderContext(scenario, linked) : undefined;
  const linkedRoute = linked ? scenario.routes.find(r => r.id === linked.routeId) : undefined;
  const linkedTrack = selected ? tracks.get(selected.id) : undefined;

  return <Panel title="Selected Vehicle & Delivery" subtitle={selected ? `${selected.id} · ${selected.type}` : "Select a vehicle from the map or list"}>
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
          <Button onClick={() => onEdit(selected.id)}><Pencil size={14} /> Edit vehicle</Button>
        </div>
      </> : <Empty title="No vehicle selected" detail="Click a vehicle in the map or table below to see its route, cargo, and delivery progress." />}
    </div>
  </Panel>;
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
  const drawerOrder = drawerSelected ? assignedOrder(scenario, drawerSelected.id) : undefined;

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
      <VehicleDetailPanel selected={selected} scenario={scenario} tracks={tracks} onEdit={id => edit({ kind: "vehicle", id })} />
    </div>

    <Panel title="Vehicle & Delivery Register" subtitle="Availability, cargo orders, destinations, and operational attention flags">
      <div className="filter-bar">
        <SearchBox value={query} onChange={setQuery} placeholder="Search vehicle ID, driver, or area…" />
        <Filter label="All vehicle types" value={type} onChange={setType} values={vehicleTypes} />
        <Filter label="All statuses" value={status} onChange={setStatus} values={vehicleStatuses} />
      </div>
      <DataTable caption="Fleet vehicles and active delivery assignments" headers={["Vehicle", "Type / Driver", "Capacity", "Cargo & Order", "Destination", "Progress", "Status", ""]} empty={!shown.length}>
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
          <Detail label="Linked relief order">{drawerOrder ? <Link className="record-link mono" href="/plans" onClick={() => { focus.close(); select("/plans", drawerOrder.id); }}>{drawerOrder.id} ({drawerOrder.status})</Link> : "Unassigned"}</Detail>
          <Detail label="Last updated">{formatDate(drawerSelected.updated)} · {formatTime(drawerSelected.updated)} IST</Detail>
        </Details>
        <div className="dialog-actions">
          <Button variant="primary" onClick={() => { const id = drawerSelected.id; focus.close(); edit({ kind: "vehicle", id }); }}><Pencil size={15} /> Edit vehicle or status</Button>
        </div>
      </div>}
    </Modal>
  </>;
}
