"use client";

import { Bell, ChevronDown, ChevronRight, CircleAlert, FlaskConical, Menu, PanelLeftClose, PanelLeftOpen, Search, Settings2, X, Zap } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { formatTime } from "@/lib/operations";
import { operationName } from "@/data/scenario";
import { useOperations } from "@/store/operations";
import { useInterface } from "@/store/interface";
import { Badge, Button, Empty, IconButton, Modal, SearchBox } from "@/components/ui/primitives";
import { EditorDialog } from "@/components/workspaces/editor";
import { SimulationDialog } from "@/components/workspaces/simulation";
import { navigation, OperationIcon, workspaceLinks } from "./navigation";

export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 32 32" fill="none">
    <path d="M16 3 27 9.5v13L16 29 5 22.5v-13L16 3Z" stroke="currentColor" strokeWidth="1.7" />
    <path d="M5 9.5 16 16l11-6.5M16 16v13M10 19l6-3 6 3M16 9v7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    <circle cx="16" cy="16" r="2.7" fill="currentColor" />
  </svg></span>;
}

function Clock() {
  const [time, setTime] = useState("");
  useEffect(() => {
    const update = () => setTime(formatTime(new Date().toISOString()));
    update();
    const timer = window.setInterval(update, 15_000);
    return () => window.clearInterval(timer);
  }, []);
  return <span className="clock mono">{time || "––:––"} <small>IST</small></span>;
}

function GlobalSearch({ open, close }: { open: boolean; close: () => void }) {
  const [query, setQuery] = useState("");
  const scenario = useOperations(state => state.scenario);
  const select = useInterface(state => state.select);
  const router = useRouter();
  const entries = [
    ...workspaceLinks.map(link => ({ name: link.label, path: link.path, id: "", type: "Workspace" })),
    ...scenario.incidents.map(entry => ({ name: entry.name, id: entry.id, path: "/disasters", type: "Incident" })),
    ...scenario.camps.map(entry => ({ name: entry.name, id: entry.id, path: "/map", type: "Relief camp" })),
    ...scenario.regions.map(entry => ({ name: entry.name, id: entry.id, path: "/map", type: "Region" })),
    ...scenario.requests.map(entry => ({ name: `${entry.id} · ${scenario.camps.find(camp => camp.id === entry.campId)?.name ?? "Relief request"}`, id: entry.id, path: "/demand", type: "Request" })),
    ...scenario.suppliers.map(entry => ({ name: entry.name, id: entry.id, path: "/suppliers", type: "Supplier" })),
    ...scenario.vehicles.map(entry => ({ name: `${entry.id} · ${entry.type}`, id: entry.id, path: "/fleet", type: "Vehicle" })),
    ...scenario.routes.map(entry => ({ name: entry.name, id: entry.id, path: "/routes", type: "Route" })),
    ...scenario.orders.map(entry => ({ name: `${entry.id} · ${entry.status}`, id: entry.id, path: "/operations", type: "Order" })),
    ...scenario.alerts.map(entry => ({ name: entry.title, id: entry.id, path: "/alerts", type: "Alert" })),
  ];
  const results = entries.filter(entry => `${entry.name} ${entry.id} ${entry.type}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, query ? 12 : 5);
  const dismiss = () => { close(); setQuery(""); };
  return <Modal open={open} onClose={dismiss} title="Search operations" description="Find a workspace, incident, location, or logistics record." focusInput>
    <div className="dialog-body">
      <SearchBox value={query} onChange={setQuery} placeholder="Search incidents, vehicles, orders…" label="Global search" />
      <div className="search-results">{results.map(entry => <button key={`${entry.path}-${entry.id}`} type="button" onClick={() => {
        if (entry.id) select(entry.path, entry.id);
        else useInterface.getState().clearFocus();
        router.push(entry.path);
        dismiss();
      }}><span>{entry.name}</span><small>{entry.type}</small><ChevronRight size={14} /></button>)}
      {!results.length && <Empty />}</div>
    </div>
  </Modal>;
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [search, setSearch] = useState(false);
  const [inbox, setInbox] = useState(false);
  const [profile, setProfile] = useState(false);
  const scenario = useOperations(state => state.scenario);
  const preferences = useOperations(state => state.preferences);
  const hydrated = useOperations(state => state.hydrated);
  const connectionError = useOperations(state => state.connectionError);
  const toast = useOperations(state => state.toast);
  const notify = useOperations(state => state.notify);
  const runSwarm = useOperations(state => state.runSwarm);
  const markRead = useOperations(state => state.markRead);
  const showSimulation = useInterface(state => state.showSimulation);
  const select = useInterface(state => state.select);
  const clearFocus = useInterface(state => state.clearFocus);
  const router = useRouter();
  const unread = scenario.alerts.filter(alert => !alert.read);
  const operation = scenario.incidents.find(incident => incident.id === preferences.operationId);
  const active = workspaceLinks.find(entry => entry.path === path);

  useEffect(() => {
    const sync = () => { if (!document.hidden) void useOperations.getState().sync(); };
    void useOperations.getState().sync();
    let last = 0;
    const timer = window.setInterval(() => {
      const active = useOperations.getState().scenario.workflows?.some(entry => entry.stages && ["Queued", "Running", "Analysing", "Coordinating", "Validating", "Replanning"].includes(entry.status));
      if (active || Date.now() - last >= 2200) { last = Date.now(); sync(); }
    }, 575);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => notify(""), 3700);
    return () => window.clearTimeout(timer);
  }, [toast, notify]);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setSearch(true); }
      if (event.key === "Escape") { setMobile(false); setProfile(false); }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  return <div className={`shell ${collapsed ? "is-collapsed" : ""} ${mobile ? "mobile-open" : ""} ${preferences.compact ? "is-compact" : ""}`}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    {mobile && <button className="mobile-backdrop" type="button" aria-label="Close navigation" onClick={() => setMobile(false)} />}
    <aside className="sidebar">
      <div className="sidebar-brand">
        <Link href="/" className="brand" title="ReliefSwarm AI" onClick={() => { setMobile(false); clearFocus(); }}>
          <BrandMark /><span className="brand-copy"><strong>ReliefSwarm<span> AI</span></strong><small>OPERATIONS PLATFORM</small></span>
        </Link>
        <IconButton className="mobile-close" label="Close navigation" onClick={() => setMobile(false)}><X size={18} /></IconButton>
      </div>
      <nav className="navigation" aria-label="Main navigation">
        {navigation.map(group => <div className="nav-group" key={group.title}>
          <div className="nav-heading">{group.title}</div>
          {group.items.map(({ label, path: href, icon: Icon }) => <Link key={href} href={href} title={label} aria-current={path === href ? "page" : undefined} onClick={() => { setMobile(false); clearFocus(); }}>
            <Icon size={17} strokeWidth={1.75} /><span>{label}</span>{href === "/alerts" && unread.length > 0 && <small aria-hidden="true" className="nav-count">{unread.length}</small>}
          </Link>)}
        </div>)}
      </nav>
      <div className="sidebar-footer">
        <button type="button" className="simulation-link" title="Crisis Simulation" aria-label="Crisis Simulation" onClick={() => { setMobile(false); showSimulation(true); }}><FlaskConical size={17} /><span>Crisis Simulation</span><ChevronRight size={14} /></button>
        <button type="button" className="collapse-link" title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}<span>Collapse sidebar</span>
        </button>
      </div>
    </aside>
    <div className="main-shell">
      <header className="topbar" inert={!hydrated}>
        <IconButton className="mobile-menu" label="Open navigation" onClick={() => setMobile(true)}><Menu size={21} /></IconButton>
        <div className="top-operation"><span className="top-operation-icon"><OperationIcon size={17} /></span><span>{operation?.id === "INC-2401" ? operationName : operation?.name ?? operationName}</span></div>
        <span className="top-operational"><i /> {connectionError ? "Reconnecting" : hydrated ? "Database connected" : "Connecting"}</span>
        <div className="top-spacer" />
        <Badge tone="amber"><FlaskConical size={12} /> Demo Mode</Badge>
        <button className="global-search" type="button" title="Search operations" aria-keyshortcuts="Control+K Meta+K" onClick={() => setSearch(true)}><Search size={16} /><span>Search operations</span><kbd aria-hidden="true">Ctrl K</kbd></button>
        {preferences.notifications && <>
          <IconButton className="top-critical" label="Critical alerts" onClick={() => router.push("/alerts?severity=Critical")}><CircleAlert size={18} />{unread.some(alert => alert.severity === "Critical") && <i />}</IconButton>
          <IconButton className="top-notifications" label="Notifications" onClick={() => setInbox(true)}><Bell size={18} />{unread.length > 0 && <i />}</IconButton>
        </>}
        <Clock />
        <div className="profile-wrap">
          <button type="button" className="profile-button" aria-label="OP user profile" aria-expanded={profile} onClick={() => setProfile(!profile)}><span>OP</span><ChevronDown size={12} /></button>
          {profile && <div className="profile-menu"><strong>Demo Operator</strong><small>Relief coordination</small><Link href="/settings" onClick={() => setProfile(false)}><Settings2 size={15} /> Settings</Link></div>}
        </div>
        <Button className="top-run" aria-label="Run AI Swarm" variant="primary" onClick={() => { void runSwarm(); clearFocus(); router.push("/swarm"); }}><Zap size={15} /><span>Run AI Swarm</span></Button>
      </header>
      <main className="workspace" id="main-content" aria-busy={!hydrated}>
        <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/">Operations</Link><ChevronRight size={13} /><span aria-current="page">{active?.label ?? "Workspace"}</span></nav>
        {connectionError && <p className="notice workspace-panel" role="status">{connectionError}{hydrated && " Displaying the last confirmed snapshot."}</p>}
        {hydrated ? children : <div className="workspace-loading" role="status">Loading shared SafeReach data…</div>}
      </main>
    </div>
    <GlobalSearch open={search} close={() => setSearch(false)} />
    <Modal open={inbox} onClose={() => setInbox(false)} title="Notifications" description={`${unread.length} unread operational alerts`} drawer>
      <div className="dialog-body">
        <div className="inline-actions"><Button onClick={() => markRead()} disabled={!unread.length}>Mark all as read</Button><Link className="button button-ghost" href="/alerts" onClick={() => setInbox(false)}>View all alerts</Link></div>
        <div className="inbox-list">{scenario.alerts.slice(0, 8).map(alert => <button key={alert.id} type="button" className="inbox-entry" onClick={() => { markRead(alert.id); select("/alerts", alert.id); router.push("/alerts"); setInbox(false); }}>
          <span><strong>{alert.title}</strong><small>{alert.category} · {formatTime(alert.time)} IST</small></span>{!alert.read && <i />}
        </button>)}</div>
      </div>
    </Modal>
    <EditorDialog />
    <SimulationDialog />
    <div className="toast-region" role="status">{toast && <div className="toast"><span className="status-dot" />{toast}<IconButton label="Dismiss message" onClick={() => notify("")}><X size={15} /></IconButton></div>}</div>
  </div>;
}
