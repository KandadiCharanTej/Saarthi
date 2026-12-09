"use client";

import { useState, type FormEvent } from "react";
import { Button, Modal } from "@/components/ui/primitives";
import { campSchema, incidentSchema, inventorySchema, orderSchema, regionSchema, requestSchema, supplierSchema, vehicleSchema } from "@/lib/validation";
import { useInterface, type Editor } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { EditorFields } from "./editor-fields";

const names: Record<Editor["kind"], string> = {
  incident: "emergency", request: "relief request", supplier: "supplier", vehicle: "vehicle", inventory: "inventory", order: "relief order", camp: "relief camp", region: "affected region",
};

function submitEditorForm(editor: Editor, id: string | undefined, raw: Record<string, unknown>, state: ReturnType<typeof useOperations.getState>) {
  switch (editor.kind) {
    case "incident": return state.saveIncident(incidentSchema.parse(raw), id);
    case "region": return state.saveRegion(regionSchema.parse(raw), id);
    case "camp": return state.saveCamp(campSchema.parse(raw), id);
    case "request": return state.saveRequest(requestSchema.parse(raw), id);
    case "supplier": return state.saveSupplier(supplierSchema.parse(raw), id);
    case "inventory": return state.saveInventory(editor.id, inventorySchema.parse(raw));
    case "vehicle": return state.saveVehicle(vehicleSchema.parse(raw), id);
    case "order": return state.createOrder(orderSchema.parse(raw), id);
  }
}

function EditorForm({ editor, close }: { editor: Editor; close: () => void }) {
  const state = useOperations();
  const id = "id" in editor ? editor.id : undefined;
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const deadline = data.get("deadline");
    const raw = {
      ...Object.fromEntries(data),
      location: [data.get("lat"), data.get("lng")],
      regionIds: data.getAll("regionIds"),
      available: data.has("available"),
      deadline: deadline ? new Date(String(deadline)).toISOString() : undefined,
      items: data.getAll("item-resource").map((resource, index) => ({ resource, quantity: data.getAll("item-quantity")[index] })),
    };
    try {
      setSaving(true);
      const result = await submitEditorForm(editor, id, raw, state);
      if (!result.ok) { setError(result.message); return; }
      state.notify(result.message);
      close();
    } catch (issue) {
      const message = (issue as { issues?: { path: PropertyKey[]; message: string }[] }).issues?.[0];
      setError(message ? `${String(message.path[0] ?? "Form")} · ${message.message}` : "The record could not be saved.");
    } finally { setSaving(false); }
  }

  return (
    <form className="dialog-body editor-form" onSubmit={submit} aria-describedby={error ? "editor-form-error" : undefined}>
      <EditorFields editor={editor} scenario={state.scenario} operationId={state.preferences.operationId} />
      {error && <p id="editor-form-error" className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <Button onClick={close}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : editor.kind === "inventory" ? "Save stock adjustment" : id ? "Save changes" : editor.kind === "order" ? "Create draft order" : "Create record"}
        </Button>
      </div>
    </form>
  );
}

export function EditorDialog() {
  const editor = useInterface(state => state.editor);
  const edit = useInterface(state => state.edit);
  const close = () => edit(null);
  const title = editor ? `${editor.kind === "inventory" ? "Adjust" : "id" in editor && editor.id ? "Edit" : "Create"} ${names[editor.kind]}` : "Edit record";
  return (
    <Modal open={!!editor} onClose={close} title={title} description="Changes apply to the shared demonstration scenario.">
      {editor && <EditorForm key={`${editor.kind}-${"id" in editor ? editor.id : ""}`} editor={editor} close={close} />}
    </Modal>
  );
}
