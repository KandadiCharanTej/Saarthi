"use client";

import { ArrowUpRight, Crosshair, MapPin } from "lucide-react";
import Link from "next/link";
import { layers, mapEntities } from "@/components/maps/map-data";
import { OperationsMap } from "@/components/maps/operations-map";
import { Badge, Button, Detail, Details, Empty, PageHeader, Panel } from "@/components/ui/primitives";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { Fleet } from "./fleet";
import { Routes } from "./routes";
import { useWorkspaceFocus } from "./shared";

const entityPaths = { incidents: "/emergencies", suppliers: "/suppliers", vehicles: "/fleet", routes: "/routes" } as const;

export { Fleet, Routes };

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
