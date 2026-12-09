"use client";

import { Plus, X } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Badge, Button, Field, IconButton, Modal, Select } from "@/components/ui/primitives";
import { center, resources } from "@/data/scenario";
import { formatNumber, getResource, stockLevels } from "@/lib/operations";
import { campSchema, incidentSchema, inventorySchema, orderSchema, regionSchema, requestSchema, supplierSchema, vehicleSchema } from "@/lib/validation";
import { useInterface, type Editor } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { incidentStatuses, incidentTypes, priorities, vehicleStatuses, vehicleTypes } from "@/types/operations";
import type { Coordinates, ItemQuantity, ResourceId } from "@/types/operations";

const names: Record<Editor["kind"], string> = {
  incident: "emergency", request: "relief request", supplier: "supplier", vehicle: "vehicle", inventory: "inventory", order: "relief order", camp: "relief camp", region: "affected region",
};

function Choice({ label, name, values, active, placeholder }: { label: string; name: string; values: readonly string[]; active?: string; placeholder?: string }) {
  return <Field label={label}><Select name={name} defaultValue={active ?? (placeholder ? "" : values[0])} required>
    {placeholder && <option value="" disabled>{placeholder}</option>}{values.map(value => <option key={value}>{value}</option>)}
  </Select></Field>;
}

function TextField({ name, label, value, type = "text", min, max, step, required = true, readOnly }: {
  name: string; label: string; value?: string | number; type?: string; min?: number; max?: number; step?: string; required?: boolean; readOnly?: boolean;
}) {
  return <Field label={label}><input name={name} type={type} defaultValue={value} min={min} max={max} step={step} required={required} readOnly={readOnly} maxLength={type === "text" ? 100 : undefined} /></Field>;
}

function LocationFields({ location = center }: { location?: Coordinates }) {
  return <><TextField name="lat" label="Latitude" type="number" step="any" min={-85} max={85} value={location[0]} />
    <TextField name="lng" label="Longitude" type="number" step="any" min={-180} max={180} value={location[1]} /></>;
}

function ItemFields({ initial, allowed = resources.map(resource => resource.id) }: { initial: ItemQuantity[]; allowed?: ResourceId[] }) {
  const [lines, setLines] = useState(initial.length ? initial : [{ resource: allowed[0] ?? "water", quantity: 100 }]);
  function addLine() {
    const resource = allowed.find(id => !lines.some(line => line.resource === id));
    if (resource) setLines([...lines, { resource, quantity: 100 }]);
  }
  if (!allowed.length) return <p className="notice">Choose a relief request to see its requested items.</p>;
  return <fieldset className="item-fields">
    <legend>Resources</legend>
    {lines.map((line, index) => <div key={index} className="item-row">
      <Field label={`Resource ${index + 1}`}><Select name="item-resource" value={line.resource} onChange={event => {
        const resource = event.target.value as ResourceId;
        setLines(lines.map((entry, row) => row === index ? { ...entry, resource } : entry));
      }}>
        {allowed.filter(id => id === line.resource || !lines.some(entry => entry.resource === id)).map(id => <option key={id} value={id}>{getResource(id).name}</option>)}
      </Select></Field>
      <Field label={`Quantity (${getResource(line.resource).unit})`}><input name="item-quantity" type="number" min={1} max={1_000_000} value={line.quantity || ""} required
        onChange={event => setLines(lines.map((entry, row) => row === index ? { ...entry, quantity: Number(event.target.value) } : entry))} /></Field>
      <IconButton label={`Remove resource ${index + 1}`} disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, row) => row !== index))}><X size={15} /></IconButton>
    </div>)}
    <Button variant="ghost" onClick={addLine} disabled={lines.length === allowed.length}><Plus size={15} /> Add resource</Button>
  </fieldset>;
}

function EditorForm({ editor, close }: { editor: Editor; close: () => void }) {
  const state = useOperations();
  const { scenario, preferences } = state;
  const id = "id" in editor ? editor.id : undefined;
  const incident = scenario.incidents.find(entry => entry.id === id);
  const request = scenario.requests.find(entry => entry.id === id);
  const supplier = scenario.suppliers.find(entry => entry.id === id);
  const vehicle = scenario.vehicles.find(entry => entry.id === id);
  const region = scenario.regions.find(entry => entry.id === id);
  const camp = scenario.camps.find(entry => entry.id === id);
  const existingOrder = scenario.orders.find(entry => entry.id === id);
  const [campIncident, setCampIncident] = useState(camp?.incidentId ?? (editor.kind === "camp" ? editor.incidentId : undefined) ?? preferences.operationId);
  const [inventoryResource, setInventoryResource] = useState<ResourceId>(editor.kind === "inventory" ? editor.resource ?? "water" : "water");
  const [orderRequestId, setOrderRequestId] = useState(editor.kind === "order" ? existingOrder?.requestId ?? editor.requestId ?? "" : "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const sourceRequest = scenario.requests.find(entry => entry.id === orderRequestId);
  const stock = stockLevels(scenario, id ?? "", inventoryResource);
  const incidents = (active?: string) => <Field label="Emergency incident"><Select name="incidentId" defaultValue={active ?? preferences.operationId} required>
    {scenario.incidents.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
  </Select></Field>;
  const priority = (active?: string, label = "Priority", name = "priority") => <Choice name={name} label={label} values={priorities} active={active ?? "High"} />;
  let fields: ReactNode;

  switch (editor.kind) {
    case "incident":
      fields = <><div className="form-grid">
        <TextField name="name" label="Emergency name" value={incident?.name} />
        <Choice name="type" label="Disaster type" values={incidentTypes} active={incident?.type} />
        {priority(incident?.severity, "Severity", "severity")}
        <Choice name="status" label="Response status" values={incidentStatuses} active={incident?.status ?? "Responding"} />
        <TextField name="population" label="Estimated affected population" type="number" value={incident?.population ?? 0} min={0} max={100_000_000} />
        <TextField name="weather" label="Simulated weather" value={incident?.weather} required={false} />
        <LocationFields location={incident?.location} />
      </div>
      <fieldset className="check-list"><legend>Affected regions</legend>{scenario.regions.map(region => <label key={region.id}><input type="checkbox" name="regionIds" value={region.id} defaultChecked={incident?.regionIds.includes(region.id)} />{region.name}</label>)}</fieldset>
      <div className="form-grid"><TextField name="risk" label="Risk indicators" value={incident?.risk} required={false} />
        <TextField name="infrastructure" label="Infrastructure disruptions" value={incident?.infrastructure} required={false} /></div>
      <Field label="Description"><textarea name="description" maxLength={250} defaultValue={incident?.description} /></Field>
      <Field label="Recommended response priority"><textarea name="recommendation" maxLength={250} defaultValue={incident?.recommendation} /></Field></>;
      break;
    case "region":
      fields = <div className="form-grid"><TextField label="Region name" name="name" value={region?.name} />
        <TextField label="Affected population" name="population" type="number" min={0} value={region?.population ?? 0} />
        <LocationFields location={region?.location} />
        <TextField label="Radius (m)" name="radius" type="number" min={1} value={region?.radius ?? 1200} />
        {priority(region?.severity, "Severity", "severity")}
        <Choice label="Accessibility" name="access" values={["Open", "Restricted", "Closed"]} active={region?.access} />
        <TextField label="Infrastructure condition" name="infrastructure" value={region?.infrastructure} required={false} />
      </div>;
      break;
    case "camp":
      fields = <div className="form-grid"><TextField label="Camp name" name="name" value={camp?.name} />
        <Field label="Emergency incident"><Select name="incidentId" value={campIncident} onChange={event => setCampIncident(event.target.value)} required>
          {scenario.incidents.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </Select></Field>
        <Field label="Affected region"><Select key={campIncident} name="regionId" defaultValue={camp?.regionId ?? ""} required>
          <option value="" disabled>Choose an incident region</option>
          {scenario.regions.filter(entry => scenario.incidents.find(incident => incident.id === campIncident)?.regionIds.includes(entry.id)).map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </Select></Field>
        <LocationFields location={camp?.location} />
        <TextField label="Capacity" name="capacity" type="number" min={1} value={camp?.capacity ?? 500} />
        <TextField label="Current occupancy" name="occupancy" type="number" min={0} value={camp?.occupancy ?? 0} />
        <Choice label="Accessibility" name="access" values={["Open", "Restricted", "Closed"]} active={camp?.access} />
        {priority(camp?.priority)}
      </div>;
      break;
    case "request":
      fields = <><div className="form-grid">{incidents(request?.incidentId)}
        <Field label="Relief camp"><Select name="campId" defaultValue={request?.campId ?? ""} required><option value="" disabled>Choose camp</option>
          {scenario.camps.map(camp => <option key={camp.id} value={camp.id}>{camp.name}</option>)}
        </Select></Field>{priority(request?.priority)}
        <TextField name="deadline" label="Required by (local time)" type="datetime-local"
          value={request?.deadline ? new Date(Date.parse(request.deadline) - new Date(request.deadline).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : undefined} required={false} />
      </div><ItemFields initial={request?.items ?? []} /></>;
      break;
    case "supplier":
      fields = <div className="form-grid">
        <TextField name="name" label="Supplier name" value={supplier?.name} />
        <TextField name="area" label="Warehouse area" value={supplier?.area} />
        <LocationFields location={supplier?.location} />
        <TextField name="reliability" label="Reliability (%)" value={supplier?.reliability ?? 90} type="number" min={0} max={100} />
        <TextField name="contact" label="Contact" value={supplier?.contact} required={false} />
        <Choice label="Warehouse accessibility" name="access" values={["Open", "Restricted", "Closed"]} active={supplier?.access} />
        <label className="checkbox"><input type="checkbox" name="available" defaultChecked={supplier?.available ?? true} /> Available for allocation</label>
      </div>;
      break;
    case "inventory":
      fields = <><p className="notice">{supplier?.name}</p><div className="form-grid">
        <Field label="Resource"><Select name="resource" value={inventoryResource} onChange={event => setInventoryResource(event.target.value as ResourceId)}>
          {resources.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </Select></Field>
        <TextField key={inventoryResource} name="total" label={`New stock total (${getResource(inventoryResource).unit})`} type="number" min={stock.reserved} max={1_000_000} value={stock.total} />
        <TextField key={`${inventoryResource}-threshold`} name="lowStock" label="Low-stock threshold" type="number" min={0} max={1_000_000}
          value={supplier?.inventory.find(row => row.resource === inventoryResource)?.lowStock ?? 50} />
      </div><p className="muted">{formatNumber(stock.reserved)} reserved · {formatNumber(stock.available)} available</p></>;
      break;
    case "vehicle":
      fields = <div className="form-grid">
        <TextField name="id" label="Vehicle ID" value={vehicle?.id} readOnly={!!vehicle} />
        <Choice name="type" label="Vehicle type" values={vehicleTypes} active={vehicle?.type} />
        <TextField name="capacity" label="Payload capacity (kg)" type="number" min={1} max={100_000} value={vehicle?.capacity} />
        <TextField name="driver" label="Assigned operator" value={vehicle?.driver} required={false} />
        <TextField name="area" label="Current area" value={vehicle?.area} />
        <Choice name="status" label="Operational status" values={vehicleStatuses.filter(status => !["Assigned", "In transit"].includes(status) || status === vehicle?.status)} active={vehicle?.status} />
        <LocationFields location={vehicle?.location} />
      </div>;
      break;
    case "order":
      fields = <><div className="form-grid">
        <Field label="Relief request"><Select name="requestId" value={orderRequestId} onChange={event => setOrderRequestId(event.target.value)} required>
          <option value="" disabled>Choose request</option>{scenario.requests.map(entry =>
            <option key={entry.id} value={entry.id}>{entry.id} · {scenario.camps.find(camp => camp.id === entry.campId)?.name}</option>)}
        </Select></Field>
        <Field label="Supplier"><Select name="supplierId" defaultValue={existingOrder?.supplierId ?? ""} required><option value="" disabled>Choose supplier</option>
          {scenario.suppliers.map(entry => <option key={entry.id} value={entry.id} disabled={!entry.available}>{entry.name}</option>)}
        </Select></Field>
        <Choice key={orderRequestId} name="priority" label="Priority" values={priorities} active={existingOrder?.priority ?? sourceRequest?.priority ?? "High"} />
        <TextField name="etaMinutes" label="Estimated travel time (min)" type="number" min={1} max={1440} value={existingOrder?.etaMinutes ?? 45} />
      </div><ItemFields key={orderRequestId} initial={existingOrder?.requestId === orderRequestId ? existingOrder?.items ?? [] : []} allowed={sourceRequest?.items.map(item => item.resource) ?? []} />
      <p className="notice"><Badge tone="amber">Human approval</Badge> New orders begin as drafts.</p></>;
      break;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const deadline = data.get("deadline");
    const raw = { ...Object.fromEntries(data), location: [data.get("lat"), data.get("lng")],
      regionIds: data.getAll("regionIds"), available: data.has("available"),
      deadline: deadline ? new Date(String(deadline)).toISOString() : undefined,
      items: data.getAll("item-resource").map((resource, index) => ({ resource, quantity: data.getAll("item-quantity")[index] })),
    };
    const save = () => {
      switch (editor.kind) {
        case "incident": { const result = incidentSchema.parse(raw); return state.saveIncident(result, id); }
        case "region": { const result = regionSchema.parse(raw); return state.saveRegion(result, id); }
        case "camp": { const result = campSchema.parse(raw); return state.saveCamp(result, id); }
        case "request": { const result = requestSchema.parse(raw); return state.saveRequest(result, id); }
        case "supplier": { const result = supplierSchema.parse(raw); return state.saveSupplier(result, id); }
        case "inventory": { const result = inventorySchema.parse(raw); return state.saveInventory(editor.id, result); }
        case "vehicle": { const result = vehicleSchema.parse(raw); return state.saveVehicle(result, id); }
        case "order": { const result = orderSchema.parse(raw); return state.createOrder(result, id); }
      }
    };
    try {
      setSaving(true);
      const result = await save();
      if (!result.ok) { setError(result.message); return; }
      state.notify(result.message);
      close();
    } catch (issue) {
      const message = (issue as { issues?: { path: PropertyKey[]; message: string }[] }).issues?.[0];
      setError(message ? `${String(message.path[0] ?? "Form")} · ${message.message}` : "The record could not be saved.");
    } finally { setSaving(false); }
  }

  return <form className="dialog-body editor-form" onSubmit={submit} aria-describedby={error ? "editor-form-error" : undefined}>{fields}{error && <p id="editor-form-error" className="form-error" role="alert">{error}</p>}
    <div className="dialog-actions"><Button onClick={close}>Cancel</Button><Button type="submit" variant="primary" disabled={saving}>{saving ? "Saving…" : editor.kind === "inventory" ? "Save stock adjustment" : id ? "Save changes" : editor.kind === "order" ? "Create draft order" : "Create record"}</Button></div>
  </form>;
}

export function EditorDialog() {
  const editor = useInterface(state => state.editor);
  const edit = useInterface(state => state.edit);
  const close = () => edit(null);
  const title = editor ? `${editor.kind === "inventory" ? "Adjust" : "id" in editor && editor.id ? "Edit" : "Create"} ${names[editor.kind]}` : "Edit record";
  return <Modal open={!!editor} onClose={close} title={title} description="Changes apply to the shared demonstration scenario.">
    {editor && <EditorForm key={`${editor.kind}-${"id" in editor ? editor.id : ""}`} editor={editor} close={close} />}
  </Modal>;
}
