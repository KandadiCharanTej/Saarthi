"use client";

import L from "leaflet";
import { Circle, MapContainer, Marker, Polygon, Polyline, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Coordinates, Scenario } from "@/types/operations";
import { activeTracks } from "@/lib/tracking";
import { layers, routeColors, type LayerId, type MapEntity } from "./map-data";

const glyphs: Record<LayerId, string> = {
  incidents: '<path d="M12 8v4m0 4h.01"/><path d="m10.3 4.7-7.5 13A1.5 1.5 0 0 0 4.1 20h15.8a1.5 1.5 0 0 0 1.3-2.3l-7.5-13a2 2 0 0 0-3.4 0z"/>',
  camps: '<path d="M3 19 12 4l9 15H3Zm5 0 4-7 4 7"/>',
  suppliers: '<path d="M3 21V8l9-5 9 5v13M3 21h18M7 21V11h10v10M7 15h10m-10 3h10"/>',
  hospitals: '<path d="M12 5v14M5 12h14"/>',
  vehicles: '<path d="M3 6h11v10H3zm11 4h4l3 3v3h-7"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
  routes: '<path d="M5 5h10a4 4 0 0 1 0 8H9a3 3 0 0 0 0 6h10"/>',
  closures: '<path d="M6 6l12 12M18 6 6 18"/>',
  risk: '<circle cx="12" cy="12" r="6"/>',
  coverage: '<circle cx="12" cy="12" r="8"/>',
};

function markerIcon(type: LayerId, selected: boolean, status: string) {
  const color = status === "Breakdown" ? "#f87171" : layers.find(layer => layer.id === type)?.color;
  const small = type === "vehicles" || type === "hospitals";
  const size = small ? 25 : 30;
  return L.divIcon({
    className: "map-icon-wrapper", iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2],
    html: `<span class="map-marker ${small ? "map-marker-small" : ""} ${selected ? "map-marker-selected" : ""}" style="--marker:${color}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[type]}</svg></span>`,
  });
}

function EntityMarker({ entry, selected, onSelect, register, interactive }: { entry: MapEntity; selected: boolean; onSelect: () => void; register?: (marker: L.Marker | null) => void; interactive: boolean }) {
  const icon = useMemo(() => markerIcon(entry.type, selected, entry.status), [entry.type, selected, entry.status]);
  return <Marker ref={register} position={entry.location} icon={icon} title={entry.name} alt={entry.name} interactive={interactive} keyboard={interactive}
    zIndexOffset={selected ? 1000 : entry.type === "camps" ? 350 : entry.type === "closures" ? 200 : 0}
    eventHandlers={{ click: onSelect, add: event => {
      const element = event.target.getElement();
      if (interactive) element?.setAttribute("aria-label", entry.name); else element?.setAttribute("aria-hidden", "true");
    } }}>
    {interactive && <Popup><strong>{entry.name}</strong><br />{entry.status} · Demonstration<br />{entry.note}</Popup>}
  </Marker>;
}
function MapMarkers({ entries, selected, onSelect, markers }: {
  entries: MapEntity[]; selected?: string; onSelect: (entry: MapEntity) => void; markers: Map<string, L.Marker>;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const sorted = [...entries].sort((a, b) => Number(b.id === selected) - Number(a.id === selected));
  const targets: L.Point[] = [];
  return sorted.map(entry => {
    const position = map.project(entry.location, zoom);
    const interactive = !targets.some(target => Math.abs(target.x - position.x) < 33 && Math.abs(target.y - position.y) < 33);
    if (interactive) targets.push(position);
    // Crowded points keep their exact geographic position. The location list provides equivalent targets.
    return <EntityMarker key={`${entry.id}-${interactive}`} entry={entry} selected={entry.id === selected} interactive={interactive} onSelect={() => onSelect(entry)}
      register={entry.type === "vehicles" ? marker => { if (marker) markers.set(entry.id, marker); else markers.delete(entry.id); } : undefined} />;
  });
}
function Movement({ scenario, follow, markers }: { scenario: Scenario; follow?: string; markers: Map<string, L.Marker> }) {
  const map = useMap();
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let last = 0;
    const render = (stamp: number) => {
      if (stamp - last >= (reduced ? 1000 : 65) || !last) {
        last = stamp;
        const tracks = activeTracks(scenario, Date.now());
        for (const [id, gps] of tracks) markers.get(id)?.setLatLng(gps.location);
        const target = follow ? tracks.get(follow)?.location ?? scenario.vehicles.find(row => row.id === follow)?.location : undefined;
        if (target && map.getCenter().distanceTo(target) > 25) map.panTo(target, { animate: false });
      }
      if (scenario.tracking?.startedAt !== undefined) frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [scenario, follow, markers, map]);
  return null;
}

function ViewControls({ target, reset, resize, initialCenter, initialZoom, fit }: {
  target?: MapEntity; reset: number; resize: boolean; initialCenter: Coordinates; initialZoom: number; fit?: Coordinates[];
}) {
  const map = useMap();
  const resetCount = useRef(reset);
  const fitRequest = useRef<Coordinates[] | undefined>(undefined);
  useEffect(() => {
    if (fit?.length && fitRequest.current !== fit) {
      fitRequest.current = fit; map.fitBounds(L.latLngBounds(fit), { padding: [45, 45], maxZoom: 14, animate: false });
    }
  }, [fit, map]);
  useEffect(() => {
    if (!target) return;
    if (target.path) map.fitBounds(L.latLngBounds(target.path), { padding: [55, 55], maxZoom: 13, animate: false });
    else map.setView(target.location, Math.max(12, map.getZoom()), { animate: false });
  }, [map, target]);
  useEffect(() => {
    if (resetCount.current !== reset) { map.setView(initialCenter, initialZoom, { animate: false }); resetCount.current = reset; }
  }, [map, reset, initialCenter, initialZoom]);
  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 50);
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(map.getContainer());
    return () => { window.clearTimeout(timer); observer.disconnect(); };
  }, [map, resize]);
  return null;
}

function floodShape([lat, lng]: Coordinates, radius: number): Coordinates[] {
  const unit = radius / 126_000;
  return [[lat + unit * .55, lng - unit * .95], [lat + unit * .9, lng - unit * .24], [lat + unit * .49, lng + unit * .43],
    [lat - unit * .09, lng + unit * 1.06], [lat - unit * .66, lng + unit * .85],
    [lat - unit * .82, lng - unit * .04], [lat - unit * .38, lng - unit * .83]];
}

const mapCenter: Coordinates = [17.405, 78.506];
export default function LeafletMap({ entries, onSelect, selectedId, target, reset, expanded, onTileError, onTilesLoad, scenario, follow, fit }: {
  entries: MapEntity[]; onSelect: (entry: MapEntity) => void; selectedId?: string; target?: MapEntity; reset: number; expanded: boolean;
  onTileError: () => void; onTilesLoad: () => void; scenario: Scenario; follow?: string; fit?: Coordinates[];
}) {
  const [markers] = useState(() => new Map<string, L.Marker>());
  const localhost = ["127.0.0.1", "localhost", "::1"].includes(window.location.hostname);
  const initialZoom = window.innerWidth < 640 ? 11 : 12;
  return <MapContainer center={mapCenter} zoom={initialZoom} minZoom={5} maxZoom={18} zoomControl scrollWheelZoom={false}
    className={`leaflet-stage${localhost ? "" : " osm-public"}`} attributionControl>
    <TileLayer url={localhost ? "https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png" : "https://tile.openstreetmap.org/{z}/{x}/{y}.png"} maxZoom={19}
      attribution={`${localhost ? '&copy; <a href="https://stadiamaps.com/attribution/">Stadia Maps</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> ' : ""}&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>`}
      eventHandlers={{ tileerror: onTileError, tileload: onTilesLoad }} />
    <ViewControls target={target} reset={reset} resize={expanded} initialCenter={mapCenter} initialZoom={initialZoom} fit={fit} />
    <Movement scenario={scenario} follow={follow} markers={markers} />
    {entries.filter(entry => entry.type === "coverage").map(entry => <Circle key={entry.id} center={entry.location} radius={entry.radius ?? 1200}
      pathOptions={{ color: "#38bdf8", weight: 1, dashArray: "3 5", fillOpacity: .07 }}><Popup>{entry.name} · {entry.note}</Popup></Circle>)}
    {entries.filter(entry => entry.type === "risk").map(entry => <Polygon key={entry.id} positions={floodShape(entry.location, entry.radius ?? 1300)}
      pathOptions={{ color: entry.status === "Critical" ? "#f87171" : "#f59e0b", dashArray: "5 5", weight: selectedId === entry.id ? 3 : 1.5, fillOpacity: .19 }}
      eventHandlers={{ click: () => onSelect(entry) }}><Popup><strong>{entry.name}</strong><br />Simulated risk zone<br />{entry.note}</Popup></Polygon>)}
    {entries.filter(entry => entry.type === "incidents").map(entry => <Circle key={entry.id} center={entry.location} radius={entry.status === "Critical" ? 1200 : 650}
      pathOptions={{ color: entry.status === "Critical" ? "#ef4444" : "#f59e0b", opacity: .7, weight: 1.5, fillOpacity: .1, dashArray: "4 6" }}
      eventHandlers={{ click: () => onSelect(entry) }} />)}
    {entries.filter(entry => entry.path).map(entry => <Polyline key={entry.id} positions={entry.path!}
      pathOptions={{ color: routeColors[entry.status as keyof typeof routeColors], dashArray: entry.status === "Original" ? undefined : "7 7", opacity: selectedId === entry.id ? 1 : .83, weight: selectedId === entry.id ? 5 : 3 }}
      eventHandlers={{ click: () => onSelect(entry) }}><Popup><strong>{entry.name}</strong><br />{entry.status} · {entry.source}<br />{entry.note}</Popup></Polyline>)}
    <MapMarkers entries={entries.filter(entry => entry.type !== "risk" && entry.type !== "routes" && entry.type !== "coverage")} selected={selectedId} onSelect={onSelect} markers={markers} />
  </MapContainer>;
}
