"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Check, ChevronDown, HelpCircle, Search, X } from "lucide-react";
import Link from "next/link";
import { useRef, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import type { WorkflowStageInfo } from "@/lib/workflow-stage";

const tones: Record<string, string> = {
  Critical: "red", High: "amber", Medium: "sky", Low: "muted", Active: "teal", Available: "teal", Delivered: "teal",
  Complete: "teal", Completed: "teal", Approved: "teal", Fulfilled: "teal", Responding: "teal", Operational: "teal", Closed: "muted",
  "In progress": "sky", "In transit": "sky", Dispatched: "sky", Assigned: "sky", Running: "sky", Proposed: "sky",
  Breakdown: "red", Blocked: "red", Failed: "red", Unavailable: "red",
  "Pending approval": "amber", "Awaiting approval": "amber", "Needs review": "amber", Paused: "amber", Delayed: "amber", "Replanning required": "amber",
  Alternative: "violet", Original: "sky", Monitoring: "sky", Contained: "teal", Open: "muted", Simulation: "amber",
  "Simulated Exercise": "amber", "Live API": "teal", "Cached": "amber",
};

export function Badge({ children, tone, dot = false }: { children: ReactNode; tone?: string; dot?: boolean }) {
  return <span className={`badge tone-${tone ?? tones[String(children)] ?? "muted"}`}>{dot && <i />}{children}</span>;
}

export function Button({ children, variant = "secondary", className = "", type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" | "success" }) {
  return <button type={type} className={`button button-${variant} ${className}`} {...props}>{children}</button>;
}

export function IconButton({ label, className = "", children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" className={`icon-button ${className}`} aria-label={label} title={label} {...props}>{children}</button>;
}

export function Modal({ open, onClose, title, description, children, drawer = false, focusInput = false }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; drawer?: boolean; focusInput?: boolean;
}) {
  const content = useRef<HTMLDivElement>(null);
  return <Dialog.Root open={open} onOpenChange={value => { if (!value) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content ref={content} className={`dialog-content ${drawer ? "drawer" : ""}`} {...(!description ? { "aria-describedby": undefined } : {})}
        onOpenAutoFocus={event => {
          const input = focusInput ? content.current?.querySelector("input") : undefined;
          if (input) { event.preventDefault(); input.focus(); }
        }}>
        <div className="dialog-header">
          <div><Dialog.Title>{title}</Dialog.Title>{description && <Dialog.Description>{description}</Dialog.Description>}</div>
          <Dialog.Close asChild><IconButton label="Close dialog"><X size={18} /></IconButton></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function ConfirmDialog({ open, onClose, title, description, consequence, confirmLabel = "Confirm", variant = "primary", busy = false, onConfirm }: {
  open: boolean; onClose: () => void; title: string; description: string; consequence?: string; confirmLabel?: string; variant?: "primary" | "danger" | "success"; busy?: boolean; onConfirm: () => void | Promise<void>;
}) {
  return <Modal open={open} onClose={onClose} title={title} description={description}>
    <div className="dialog-body detail-body">
      {consequence && <div className="notice"><div><strong>What happens next</strong><p>{consequence}</p></div></div>}
      <div className="dialog-actions">
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant={variant} disabled={busy} onClick={() => void onConfirm()}>{busy ? "Working…" : confirmLabel}</Button>
      </div>
    </div>
  </Modal>;
}

export function HelpHint({ label = "What does this do?", text }: { label?: string; text: string }) {
  return <details className="hint-details">
    <summary><HelpCircle size={13} aria-hidden /> {label}</summary>
    <div className="hint-body">{text}</div>
  </details>;
}

export function WorkflowStepper({ stages, title = "Emergency response workflow", activeHint }: {
  stages: WorkflowStageInfo[]; title?: string; activeHint?: string;
}) {
  return <section className="stepper-panel" aria-label={title}>
    <div className="stepper-header">
      <strong>{title}</strong>
      {activeHint && <span>{activeHint}</span>}
    </div>
    <div className="stepper-track">
      {stages.map(stage => <Link key={stage.key} href={stage.href} title={`${stage.label}: ${stage.shortDescription}`}
        className={`step-item ${stage.state === "done" ? "is-done" : stage.state === "current" ? "is-current" : ""}`}
        aria-current={stage.state === "current" ? "step" : undefined}>
        <div className="step-top">
          <span className="step-num" aria-hidden>{stage.state === "done" ? <Check size={11} strokeWidth={2.8} /> : stage.number}</span>
          <span>Stage {stage.number}</span>
        </div>
        <span className="step-label">{stage.label}</span>
        <span className="step-detail">{stage.detail}</span>
      </Link>)}
    </div>
  </section>;
}

export function PageHeader({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <header className="page-heading">
    <div><h1>{title}</h1><p>{description}</p></div>
    {action && <div className="page-actions">{action}</div>}
  </header>;
}

export function Panel({ title, subtitle, action, children, className = "" }: { title?: ReactNode; subtitle?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}>
    {title && <div className="panel-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>}
    {children}
  </section>;
}

export function SearchBox({ value, onChange, placeholder = "Search records…", label = "Search records" }: {
  value: string; onChange: (value: string) => void; placeholder?: string; label?: string;
}) {
  return <label className="search-input"><Search size={16} aria-hidden /><input value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} aria-label={label} />
    {value && <IconButton label="Clear search" onClick={() => onChange("")}><X size={14} /></IconButton>}</label>;
}

export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <span className="select-shell"><select {...props}>{children}</select><ChevronDown size={14} aria-hidden /></span>;
}

export function Filter({ label, value, onChange, values }: { label: string; value: string; onChange: (value: string) => void; values: readonly string[] }) {
  return <Select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
    <option value="">{label}</option>{values.map(option => <option key={option}>{option}</option>)}
  </Select>;
}

export function Progress({ value, label }: { value: number; label: string }) {
  return <div className="progress" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
    <span style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
  </div>;
}

export function Empty({ title = "No matching records", detail = "Try another search or clear the filters." }: { title?: string; detail?: string }) {
  return <div className="empty"><Search size={22} aria-hidden /><strong>{title}</strong><p>{detail}</p></div>;
}

export function DataTable({ headers, children, empty = false, caption }: { headers: string[]; children: ReactNode; empty?: boolean; caption?: string }) {
  if (empty) return <Empty />;
  const label = caption ?? `Operational table: ${headers.filter(Boolean).join(", ")}`;
  return <div className="table-scroll" tabIndex={0} role="region" aria-label={label}><table>
    <caption className="sr-only">{label}</caption>
    <thead><tr>{headers.map(header => <th key={header} scope="col">{header || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}

export function Details({ children }: { children: ReactNode }) {
  return <dl className="details-grid">{children}</dl>;
}

export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

export function TabBar<T extends string>({ values, value, onChange, label }: { values: readonly T[]; value: T; onChange: (value: T) => void; label: string }) {
  return <div className="tabs" role="group" aria-label={label}>{values.map(entry =>
    <button key={entry} type="button" className={entry === value ? "active" : ""} aria-pressed={entry === value} onClick={() => onChange(entry)}>{entry}</button>
  )}</div>;
}
