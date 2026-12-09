"use client";

import { Boxes, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Badge, Button, DataTable, Detail, Details, Filter, Modal, PageHeader, Panel, SearchBox, TabBar } from "@/components/ui/primitives";
import { center } from "@/data/scenario";
import { distanceKm, formatNumber, getResource, resourceTotals, stockLevels } from "@/lib/operations";
import { useOperations } from "@/store/operations";
import { useInterface } from "@/store/interface";
import { contains, SummaryStrip, useWorkspaceFocus } from "./shared";

export function Suppliers() {
  const scenario = useOperations(state => state.scenario);
  const operationId = useOperations(state => state.preferences.operationId);
  const edit = useInterface(state => state.edit);
  const focus = useWorkspaceFocus("/suppliers");
  const [tab, setTab] = useState<"Suppliers" | "Inventory">("Suppliers");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [stockFilter, setStockFilter] = useState("");
  const selected = scenario.suppliers.find(entry => entry.id === focus.id);
  const hub = scenario.incidents.find(entry => entry.id === operationId)?.location ?? center;
  const totals = resourceTotals(scenario);
  const shown = scenario.suppliers.filter(entry => contains(query, entry.name, entry.area, entry.id, ...entry.inventory.map(item => getResource(item.resource).name))
    && (!status || (entry.available ? "Available" : "Unavailable") === status));
  const stockRows = scenario.suppliers.flatMap(supplier => supplier.inventory.map(item => ({ supplier, ...getResource(item.resource), ...stockLevels(scenario, supplier.id, item.resource) })))
    .filter(row => contains(query, row.name, row.supplier.name, row.supplier.area) && (!status || (row.supplier.available ? "Available" : "Unavailable") === status)
      && (!stockFilter || (row.unreserved < 50 ? "Low stock" : "In stock") === stockFilter));
  return <>
    <PageHeader title="Suppliers & Inventory" description="Manage regional warehouses, supplier readiness, and relief stock reservations." action={
      <Button variant="primary" onClick={() => edit({ kind: "supplier" })}><Plus size={16} /> Register supplier</Button>} />
    <SummaryStrip items={[
      { label: "Regional suppliers", value: scenario.suppliers.length }, { label: "Available suppliers", value: scenario.suppliers.filter(entry => entry.available).length },
      { label: "Available inventory units", value: formatNumber(totals.reduce((sum, entry) => sum + entry.available, 0)) },
      { label: "Resource categories with shortages", value: totals.filter(entry => entry.shortage > 0).length },
    ]} />
    {totals.some(entry => entry.shortage) && <div className="notice stock-notice"><Boxes size={17} /><span><strong>Regional stock gaps</strong> · {totals.filter(entry => entry.shortage).map(entry => `${entry.name} (${formatNumber(entry.shortage)} ${entry.unit})`).join(" · ")}</span></div>}
    <Panel title={tab === "Suppliers" ? "Supplier directory" : "Warehouse inventory"} action={<TabBar label="Supplier view" values={["Suppliers", "Inventory"]} value={tab} onChange={setTab} />}>
      <div className="filter-bar"><SearchBox value={query} onChange={setQuery} placeholder="Search suppliers, areas, or resources…" /><Filter label="All availability" value={status} onChange={setStatus} values={["Available", "Unavailable"]} />
        {tab === "Inventory" && <Filter label="All stock levels" value={stockFilter} onChange={setStockFilter} values={["Low stock", "In stock"]} />}</div>
      {tab === "Suppliers" ? <DataTable headers={["Supplier", "Warehouse area", "Resources", "Distance to incident", "Reliability", "Availability", ""]} empty={!shown.length}>
        {shown.map(entry => <tr key={entry.id}><td><button className="record-link" type="button" onClick={() => focus.open(entry.id)}>{entry.name}</button><small className="mono">{entry.id}</small></td>
          <td>{entry.area}</td><td>{entry.inventory.filter(row => row.total > 0).length} categories</td><td>{distanceKm(hub, entry.location).toFixed(1)} km</td>
          <td>{entry.reliability}%</td><td><Badge dot>{entry.available ? "Available" : "Unavailable"}</Badge></td>
          <td><Button onClick={() => focus.open(entry.id)}>Open</Button></td></tr>)}
      </DataTable> : <DataTable headers={["Resource", "Supplier", "Total", "Reserved", "Available", "Unit", "Stock level", ""]} empty={!stockRows.length}>
        {stockRows.map(row => <tr key={`${row.supplier.id}-${row.id}`}><td><strong>{row.name}</strong></td><td><button className="record-link" type="button" onClick={() => focus.open(row.supplier.id)}>{row.supplier.name}</button></td>
          <td>{formatNumber(row.total)}</td><td>{formatNumber(row.reserved)}</td><td>{formatNumber(row.available)}</td><td>{row.unit}</td><td><Badge tone={row.unreserved < 50 ? "amber" : "teal"}>{row.unreserved < 50 ? "Low stock" : "In stock"}</Badge></td>
          <td><Button onClick={() => edit({ kind: "inventory", id: row.supplier.id, resource: row.id })}>Adjust stock</Button></td></tr>)}
      </DataTable>}
    </Panel>
    <Modal open={!!selected} onClose={focus.close} title={selected?.name ?? "Supplier details"} description={selected?.id} drawer>
      {selected && <div className="dialog-body detail-body">
        <div className="inline-actions"><Badge dot>{selected.available ? "Available" : "Unavailable"}</Badge><Badge tone="sky">{selected.reliability}% reliability</Badge></div>
        <Details><Detail label="Warehouse">{selected.area}</Detail><Detail label="Contact">{selected.contact || "No contact entered"}</Detail>
          <Detail label="Straight-line distance">{distanceKm(hub, selected.location).toFixed(1)} km</Detail><Detail label="Coordinates"><span className="mono">{selected.location.join(", ")}</span></Detail></Details>
        <section><h3>Warehouse stock</h3><DataTable headers={["Resource", "Total", "Reserved", "Available"]} empty={!selected.inventory.length}>
          {selected.inventory.map(item => { const stock = stockLevels(scenario, selected.id, item.resource); const resource = getResource(item.resource);
            return <tr key={item.resource}><td>{resource.name}<small>{resource.unit}</small></td><td>{formatNumber(stock.total)}</td><td>{formatNumber(stock.reserved)}</td><td>{formatNumber(stock.available)}</td></tr>;
          })}
        </DataTable></section>
        <div className="dialog-actions"><Button onClick={() => { const id = selected.id; focus.close(); edit({ kind: "supplier", id }); }}><Pencil size={15} /> Edit supplier</Button>
          <Button variant="primary" onClick={() => { const id = selected.id; focus.close(); edit({ kind: "inventory", id }); }}><SlidersHorizontal size={15} /> Adjust stock</Button></div>
      </div>}
    </Modal>
  </>;
}
