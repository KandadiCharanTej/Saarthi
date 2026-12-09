"use client";

import { useInterface } from "@/store/interface";
import { Badge, Empty } from "@/components/ui/primitives";
import { formatDate, formatTime } from "@/lib/operations";
import type { OperationalEvent } from "@/types/operations";

export function useWorkspaceFocus(page: string) {
  const focus = useInterface(state => state.focus);
  const select = useInterface(state => state.select);
  const close = useInterface(state => state.clearFocus);
  return { id: focus?.page === page ? focus.id : undefined, open: (id: string) => select(page, id), close };
}

export function contains(query: string, ...values: (string | undefined)[]) {
  return values.join(" ").toLowerCase().includes(query.trim().toLowerCase());
}

export function Timeline({ events }: { events: OperationalEvent[] }) {
  if (!events.length) return <Empty title="No timeline updates yet" detail="Updates appear here as records change." />;
  return <ol className="timeline">{[...events].reverse().map(event => <li key={event.id}>
    <span className="timeline-dot" /><div><strong>{event.title}</strong><p>{event.detail}</p></div><time>{formatDate(event.time)} · {formatTime(event.time)} IST</time>
  </li>)}</ol>;
}

export function SummaryStrip({ items }: { items: { label: string; value: string | number; detail?: string; tone?: string }[] }) {
  return <div className="summary-strip">{items.map(item => <section key={item.label}>
    <span>{item.label}</span><strong>{item.value}</strong>{item.detail && <small>{item.tone ? <Badge tone={item.tone}>{item.detail}</Badge> : item.detail}</small>}
  </section>)}</div>;
}
