"use client";

import { Boxes, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Badge, Button, DataTable, Detail, Details, Filter, HelpHint, Modal, PageHeader, Panel, SearchBox, TabBar } from "@/components/ui/primitives";
import { center } from "@/data/scenario";
import { distanceKm, formatNumber, getResource, resourceTotals, stockLevels } from "@/lib/operations";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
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

  const shown = scenario.suppliers.filter(entry =>
    contains(query, entry.name, entry.area, entry.id, ...entry.inventory.map(item => getResource(item.resource).name))
    && (!status || (entry.available ? "Available" : "Unavailable") === status));

  const stockRows = scenario.suppliers.flatMap(supplier => supplier.inventory.map(item => {
    const levels = stockLevels(scenario, supplier.id, item.resource);
    const threshold = item.lowStock ?? 50;
    const stockState = !supplier.available || supplier.access === "Closed"
      ? "Unavailable"
      : levels.unreserved < threshold
        ? "Low stock"
        : "Available";
    return { supplier, ...getResource(item.resource), ...levels, threshold, stockState };
  })).filter(row =>
    contains(query, row.name, row.supplier.name, row.supplier.area)
    && (!status || (row.supplier.available ? "Available" : "Unavailable") === status)
    && (!stockFilter || row.stockState === stockFilter));

  return <>
    <PageHeader
      title="Suppliers & Inventory"
      description="Monitor supplier readiness, reserved vs. available stock, and regional supply gaps."
      action={<>
        <HelpHint label="How stock reservation works" text="Total stock is everything in the warehouse. Reserved stock is locked for approved orders awaiting dispatch. Available stock is what can still be allocated to new orders." />
        <Button variant="primary" onClick={() => edit({ kind: "supplier" })}><Plus size={15} /> Register supplier</Button>
      </>}
    />

    <SummaryStrip items={[
      { label: "Total suppliers", value: scenario.suppliers.length, detail: `${scenario.suppliers.filter(e => e.available).length} operational` },
      { label: "Available stock", value: formatNumber(totals.reduce((sum, entry) => sum + entry.available, 0)), detail: "Unreserved & ready to allocate" },
      { label: "Reserved stock", value: formatNumber(totals.reduce((sum, entry) => sum + entry.reserved, 0)), detail: "Locked for approved orders" },
      { label: "Low or short categories", value: totals.filter(entry => entry.shortage > 0).length, detail: "Needs additional supply" },
    ]} />

    {totals.some(entry => entry.shortage > 0) && (
      <div className="notice stock-notice">
        <Boxes size={17} />
        <div>
          <strong>Regional supply shortages detected</strong>
          <p>{totals.filter(entry => entry.shortage > 0).map(entry => `${entry.name}: ${formatNumber(entry.shortage)} ${entry.unit} short`).join(" · ")}</p>
        </div>
      </div>
    )}

    <Panel
      title={tab === "Suppliers" ? "Supplier Directory" : "Warehouse Inventory Breakdown"}
      subtitle={tab === "Suppliers" ? "Warehouses ranked by proximity and readiness for the active emergency" : "Total, reserved, available, and low-stock status across every warehouse"}
      action={<TabBar label="Supplier view" values={["Suppliers", "Inventory"]} value={tab} onChange={setTab} />}
    >
      <div className="filter-bar">
        <SearchBox value={query} onChange={setQuery} placeholder="Search suppliers, areas, or supplies…" />
        <Filter label="All supplier status" value={status} onChange={setStatus} values={["Available", "Unavailable"]} />
        {tab === "Inventory" && <Filter label="All stock states" value={stockFilter} onChange={setStockFilter} values={["Available", "Low stock", "Unavailable"]} />}
      </div>

      {tab === "Suppliers" ? (
        <DataTable headers={["Supplier", "Area", "Distance", "Reliability", "AI Selection Context", "Status", ""]} empty={!shown.length}>
          {shown.map(entry => {
            const dist = distanceKm(hub, entry.location);
            return <tr key={entry.id}>
              <td><button className="record-link" type="button" onClick={() => focus.open(entry.id)}>{entry.name}</button><small className="mono">{entry.id}</small></td>
              <td>{entry.area}<small>{entry.access ?? "Open"} access</small></td>
              <td>{dist.toFixed(1)} km</td>
              <td>{entry.reliability}%</td>
              <td><small style={{ margin: 0 }}>{entry.available ? `Eligible for allocation · ${dist.toFixed(1)} km from incident hub` : "Unavailable for new allocations"}</small></td>
              <td><Badge dot>{entry.available ? "Available" : "Unavailable"}</Badge></td>
              <td><Button onClick={() => focus.open(entry.id)}>View stock</Button></td>
            </tr>;
          })}
        </DataTable>
      ) : (
        <DataTable headers={["Supply", "Supplier", "Total stock", "Reserved", "Available", "Status", ""]} empty={!stockRows.length}>
          {stockRows.map(row => <tr key={`${row.supplier.id}-${row.id}`}>
            <td><strong>{row.name}</strong><small>{row.unit}</small></td>
            <td><button className="record-link" type="button" onClick={() => focus.open(row.supplier.id)}>{row.supplier.name}</button></td>
            <td>{formatNumber(row.total)}</td>
            <td>{formatNumber(row.reserved)}</td>
            <td><strong>{formatNumber(row.available)}</strong></td>
            <td><Badge tone={row.stockState === "Available" ? "teal" : row.stockState === "Low stock" ? "amber" : "red"} dot>{row.stockState}</Badge></td>
            <td><Button onClick={() => edit({ kind: "inventory", id: row.supplier.id, resource: row.id })}>Adjust stock</Button></td>
          </tr>)}
        </DataTable>
      )}
    </Panel>

    <Modal open={!!selected} onClose={focus.close} title={selected?.name ?? "Supplier details"} description={`${selected?.id ?? ""} · ${selected?.area ?? ""}`} drawer>
      {selected && <div className="dialog-body detail-body">
        <div className="inline-actions">
          <Badge dot>{selected.available ? "Available" : "Unavailable"}</Badge>
          <Badge tone="sky">{selected.reliability}% reliability</Badge>
          <Badge>{selected.access ?? "Open"} access</Badge>
        </div>
        <div className="notice">
          <div>
            <strong>Why AI selects this supplier</strong>
            <p>{selected.available
              ? `This warehouse is ${distanceKm(hub, selected.location).toFixed(1)} km from the incident hub with ${selected.reliability}% historical reliability and unreserved stock ready for allocation.`
              : "Currently marked unavailable; AI skips this supplier for new allocations while preserving any in-transit deliveries."}
            </p>
          </div>
        </div>
        <Details>
          <Detail label="Warehouse area">{selected.area}</Detail>
          <Detail label="Contact">{selected.contact || "No contact entered"}</Detail>
          <Detail label="Distance to incident">{distanceKm(hub, selected.location).toFixed(1)} km (straight-line)</Detail>
          <Detail label="Coordinates"><span className="mono">{selected.location.join(", ")}</span></Detail>
        </Details>
        <section>
          <h3>Warehouse stock breakdown</h3>
          <DataTable headers={["Supply", "Total", "Reserved", "Available", "Status"]} empty={!selected.inventory.length}>
            {selected.inventory.map(item => {
              const stock = stockLevels(scenario, selected.id, item.resource);
              const resource = getResource(item.resource);
              const low = !selected.available ? "Unavailable" : stock.unreserved < (item.lowStock ?? 50) ? "Low stock" : "Available";
              return <tr key={item.resource}>
                <td>{resource.name}<small>{resource.unit}</small></td>
                <td>{formatNumber(stock.total)}</td>
                <td>{formatNumber(stock.reserved)}</td>
                <td><strong>{formatNumber(stock.available)}</strong></td>
                <td><Badge tone={low === "Available" ? "teal" : low === "Low stock" ? "amber" : "red"}>{low}</Badge></td>
              </tr>;
            })}
          </DataTable>
        </section>
        <div className="dialog-actions">
          <Button onClick={() => { const id = selected.id; focus.close(); edit({ kind: "supplier", id }); }}><Pencil size={15} /> Edit supplier</Button>
          <Button variant="primary" onClick={() => { const id = selected.id; focus.close(); edit({ kind: "inventory", id }); }}><SlidersHorizontal size={15} /> Adjust stock</Button>
        </div>
      </div>}
    </Modal>
  </>;
}
