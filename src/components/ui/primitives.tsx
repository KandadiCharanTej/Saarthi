"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ChevronDown, Search, X } from "lucide-react";
import { useRef, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";

const tones: Record<string, string> = {
  Critical: "red", High: "amber", Medium: "sky", Low: "muted", Active: "teal", Available: "teal", Delivered: "teal",
  Complete: "teal", Approved: "teal", Fulfilled: "teal", Responding: "teal", Operational: "teal", Closed: "muted",
  "In progress": "sky", "In transit": "sky", Dispatched: "sky", Assigned: "sky", Running: "sky", Proposed: "sky",
  Breakdown: "red", Blocked: "red", Failed: "red", "Pending approval": "amber", "Needs review": "amber", Paused: "amber", Delayed: "amber", "Replanning required": "amber",
  Alternative: "violet", Original: "sky", Monitoring: "sky", Contained: "teal", Open: "muted", Simulation: "amber",
};

export function Badge({ children, tone, dot = false }: { children: ReactNode; tone?: string; dot?: boolean }) {
  return <span className={`badge tone-${tone ?? tones[String(children)] ?? "muted"}`}>{dot && <i />}{children}</span>;
}

export function Button({ children, variant = "secondary", className = "", type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" }) {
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
  return <label className="search-input"><Search size={16} /><input value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} aria-label={label} />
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
  return <div className="empty"><Search size={22} /><strong>{title}</strong><p>{detail}</p></div>;
}

export function DataTable({ headers, children, empty = false }: { headers: string[]; children: ReactNode; empty?: boolean }) {
  if (empty) return <Empty />;
  return <div className="table-scroll"><table><thead><tr>{headers.map(header => <th key={header} scope="col">{header || <span className="sr-only">Actions</span>}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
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
