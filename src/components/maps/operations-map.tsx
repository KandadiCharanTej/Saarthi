"use client";

import dynamic from "next/dynamic";
import { Crosshair, Layers3, LocateFixed, MapPin, Maximize, Minimize, RefreshCw, Search, Truck, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, IconButton, SearchBox } from "@/components/ui/primitives";
import { useOperations } from "@/store/operations";
import { layers, mapEntities, type LayerId, type MapEntity } from "./map-data";
import type { Coordinates } from "@/types/operations";

const LeafletMap = dynamic(() => import("./leaflet-map"), { ssr: false, loading: () => <div className="map-loading">Loading interactive map…</div> });

export function OperationsMap({ mode = "command", selectedId, onSelect, routeIds }: {
  mode?: "command" | "full" | "fleet" | "routes"; selectedId?: string; onSelect?: (entry: MapEntity) => void; routeIds?: string[];
}) {
  const scenario = useOperations(state => state.scenario);
  const operation = useOperations(state => state.preferences.operationId);
  const sync = useOperations(state => state.sync);
  const entities = useMemo(() => mapEntities(scenario), [scenario]);
  const initialLayers = mode === "fleet"
    ? ["vehicles", "camps", "suppliers", "routes"]
    : mode === "routes"
      ? ["routes", "camps", "suppliers", "closures", "risk"]
      : ["risk", "camps", "suppliers", "vehicles", "routes", "closures"];
  const [enabled, setEnabled] = useState<LayerId[]>(initialLayers as LayerId[]);
  const [localId, setLocalId] = useState<string>();
  const [targetId, setTargetId] = useState<string>();
  const [layersOpen, setLayersOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LayerId | "">("");
  const [expanded, setExpanded] = useState(false);
  const [reset, setReset] = useState(0);
  const [tileError, setTileError] = useState(false);
  const [following, setFollowing] = useState<string>();
  const [fit, setFit] = useState<Coordinates[]>();
  const html = useRef<HTMLDivElement>(null);
  const activeId = selectedId ?? localId;
  const active = entities.find(entry => entry.id === activeId);
  const target = entities.find(entry => entry.id === (selectedId ?? targetId));
  const scoped = entities.filter(entry => entry.type !== "routes" || !routeIds || routeIds.includes(entry.id));
  const visible = scoped.filter(entry => (enabled.includes(entry.type) && (!filter || filter === entry.type)) || entry.id === activeId);
  const matches = scoped.filter(entry => `${entry.name} ${entry.id} ${entry.note}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 7);

  function choose(entry: MapEntity, focus = false) {
    setLocalId(entry.id);
    if (focus) { setTargetId(entry.id); setQuery(""); setSearchOpen(false); }
    onSelect?.(entry);
  }

  useEffect(() => {
    const syncFull = () => setExpanded(document.fullscreenElement === html.current);
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") { setExpanded(false); setLayersOpen(false); setSearchOpen(false); } };
    document.addEventListener("fullscreenchange", syncFull);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("fullscreenchange", syncFull); document.removeEventListener("keydown", close); };
  }, []);

  async function toggleFullscreen() {
    if (document.fullscreenElement === html.current) await document.exitFullscreen();
    else if (expanded) setExpanded(false);
    else if (html.current?.requestFullscreen) {
      try { await html.current.requestFullscreen(); } catch { setExpanded(true); }
    } else setExpanded(true);
  }

  return <><div ref={html} className={`map-wrap map-${mode} ${expanded ? "map-expanded" : ""}`} aria-label="Interactive Hyderabad operations map">
    <LeafletMap entries={visible} selectedId={activeId} target={target} reset={reset} expanded={expanded} scenario={scenario} follow={following} fit={fit}
      onSelect={choose} onTileError={() => setTileError(true)} onTilesLoad={() => setTileError(false)} />
    <div className="map-source"><i /> {tileError ? "Basemap unavailable" : "HYDERABAD SECTOR"} <span>·</span> <b>SIMULATED OVERLAYS</b></div>
    <div className="map-tools">
      <IconButton label="Search map locations" aria-expanded={searchOpen} onClick={() => { setSearchOpen(!searchOpen); setLayersOpen(false); }}><Search size={16} /></IconButton>
      <IconButton label="Toggle map layers" aria-expanded={layersOpen} onClick={() => { setLayersOpen(!layersOpen); setSearchOpen(false); }}><Layers3 size={16} /></IconButton>
      <IconButton label="Fit map to active emergency" onClick={() => {
        setFollowing(undefined); setTargetId(undefined);
        const incident = scenario.incidents.find(row => row.id === operation);
        const points = scenario.regions.filter(row => incident?.regionIds.includes(row.id)).map(row => row.location);
        setFit(points.length ? points : incident ? [incident.location] : undefined);
        if (!incident) setReset(reset + 1);
      }}><LocateFixed size={16} /></IconButton>
      <IconButton label="Refresh map data" onClick={() => void sync()}><RefreshCw size={16} /></IconButton>
      {active?.type === "vehicles" && <IconButton label={following ? "Stop following vehicle" : "Follow selected vehicle"} aria-pressed={!!following} onClick={() => setFollowing(following ? undefined : active.id)}><Truck size={16} /></IconButton>}
      <IconButton label={expanded ? "Exit fullscreen map" : "Expand map fullscreen"} onClick={() => void toggleFullscreen()}>{expanded ? <Minimize size={16} /> : <Maximize size={16} />}</IconButton>
    </div>
    {searchOpen && <div className="map-popover map-search">
      <SearchBox value={query} onChange={setQuery} placeholder="Find camp, supplier, vehicle…" label="Search map locations" />
      {matches.map(entry => <button key={entry.id} type="button" onClick={() => choose(entry, true)}><MapPin size={14} /> <span>{entry.name}</span></button>)}
      {!matches.length && <p className="muted">No matching locations</p>}
    </div>}
    {layersOpen && <div className="map-popover map-layer-control">
      <strong>Map layers</strong>
      {layers.map(layer => <label key={layer.id}><input type="checkbox" checked={enabled.includes(layer.id)}
        onChange={event => setEnabled(event.target.checked ? [...enabled, layer.id] : enabled.filter(id => id !== layer.id))} />
        <i style={{ background: layer.color }} />{layer.label}</label>)}
      <label className="map-filter">Filter markers<select aria-label="Filter map markers" value={filter} onChange={event => setFilter(event.target.value as LayerId | "")}><option value="">All layers</option>{layers.map(layer => <option value={layer.id} key={layer.id}>{layer.label}</option>)}</select></label>
    </div>}
    {active && mode === "command" && <div className="map-selection"><Crosshair size={16} /><span><strong>{active.name}</strong><small>{active.note}</small></span><Badge>{active.status}</Badge><IconButton label="Clear map selection" onClick={() => { setLocalId(undefined); setTargetId(undefined); }}><X size={15} /></IconButton></div>}
    <div className="map-legend" aria-label="Map legend">{(mode === "command" ? layers.filter(layer => ["risk", "camps", "suppliers", "vehicles", "routes", "closures"].includes(layer.id)) : layers.filter(layer => enabled.includes(layer.id))).map(layer =>
      <span key={layer.id}><i style={{ background: layer.color }} />{layer.label}</span>)}</div>
  </div>
  <details className="map-entities"><summary>Accessible location & route directory ({scoped.length} items)</summary><ul className="plain-list">
    {scoped.map(entry => <li key={entry.id}><button className="record-link" type="button" onClick={() => {
      if (!enabled.includes(entry.type)) setEnabled([...enabled, entry.type]);
      setFilter(""); choose(entry, true);
    }}>{entry.name} <span className="muted">· {entry.status}</span></button><small>{entry.source ?? entry.note}</small></li>)}
  </ul></details></>;
}
