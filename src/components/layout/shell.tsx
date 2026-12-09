"use client";

import { Bell, ChevronDown, ChevronRight, CircleAlert, CloudRain, FlaskConical, Menu, PanelLeftClose, PanelLeftOpen, Play, Search, Settings2, X, Zap } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Badge, Button, Empty, IconButton, Modal, SearchBox } from "@/components/ui/primitives";
import { EditorDialog } from "@/components/workspaces/editor";
import { GuidedTourOverlay } from "@/components/workspaces/guided-demo";
import { SimulationDialog } from "@/components/workspaces/simulation";
import { operationName } from "@/data/scenario";
import { SWARM_POLL_ACTIVE_MS, SWARM_POLL_IDLE_MS, WEATHER_CACHE_TTL_MS } from "@/lib/config";
import { formatTime } from "@/lib/operations";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import { legacyPathLabels, navigation, OperationIcon, workspaceLinks } from "./navigation";

export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 32 32" fill="none">
    <circle cx="16" cy="17.5" r="10.5" stroke="currentColor" strokeWidth="1.9" />
    <circle cx="16" cy="17.5" r="2.6" fill="#172033" />
    <path d="M16 3.5 18.6 8.6 16 7.4 13.4 8.6Z" fill="#B45309" />
    <path d="M16 7v7.9M16 20.1V28M5.5 17.5h7.9M18.6 17.5h7.9M8.6 10.1l5.5 5.5M17.9 19.4l5.5 5.5M23.4 10.1l-5.5 5.5M14.1 19.4l-5.5 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <circle cx="26.5" cy="17.5" r="1.4" fill="currentColor" />
    <circle cx="5.5" cy="17.5" r="1.4" fill="currentColor" />
    <circle cx="16" cy="28" r="1.4" fill="currentColor" />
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
    ...scenario.incidents.map(entry => ({ name: entry.name, id: entry.id, path: "/emergencies", type: "Emergency" })),
    ...scenario.camps.map(entry => ({ name: entry.name, id: entry.id, path: "/routes", type: "Relief camp" })),
    ...scenario.regions.map(entry => ({ name: entry.name, id: entry.id, path: "/routes", type: "Affected area" })),
    ...scenario.requests.map(entry => ({ name: `${entry.id} · ${scenario.camps.find(camp => camp.id === entry.campId)?.name ?? "Relief request"}`, id: entry.id, path: "/requests", type: "Relief request" })),
    ...scenario.suppliers.map(entry => ({ name: entry.name, id: entry.id, path: "/suppliers", type: "Supplier" })),
    ...scenario.vehicles.map(entry => ({ name: `${entry.id} · ${entry.type}`, id: entry.id, path: "/fleet", type: "Vehicle" })),
    ...scenario.routes.map(entry => ({ name: entry.name, id: entry.id, path: "/routes", type: "Route" })),
    ...scenario.orders.map(entry => ({ name: `${entry.id} · ${entry.status}`, id: entry.id, path: "/plans", type: "Response order" })),
    ...scenario.alerts.map(entry => ({ name: entry.title, id: entry.id, path: "/reports", type: "Alert" })),
  ];
  const results = entries.filter(entry => `${entry.name} ${entry.id} ${entry.type}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, query ? 12 : 6);
  const dismiss = () => { close(); setQuery(""); };
  return <Modal open={open} onClose={dismiss} title="Search operations" description="Jump directly to any workspace, emergency, relief request, supplier, vehicle, or route." focusInput>
    <div className="dialog-body">
      <SearchBox value={query} onChange={setQuery} placeholder="Search emergencies, camps, vehicles, orders…" label="Global search" />
      <div className="search-results">{results.map(entry => <button key={`${entry.path}-${entry.id}-${entry.name}`} type="button" onClick={() => {
        if (entry.id) select(entry.path, entry.id);
        else useInterface.getState().clearFocus();
        router.push(entry.path);
        dismiss();
      }}><span>{entry.name}</span><small>{entry.type}</small><ChevronRight size={14} /></button>)}
      {!results.length && <Empty />}</div>
    </div>
  </Modal>;
}

const pathAliases: Record<string, string> = {
  "/disasters": "/emergencies",
  "/operations": "/plans",
  "/demand": "/requests",
  "/map": "/routes",
  "/swarm": "/ai",
  "/simulation": "/simulator",
  "/analytics": "/reports",
  "/alerts": "/reports",
};

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const canonicalPath = pathAliases[path] ?? path;
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [search, setSearch] = useState(false);
  const [inbox, setInbox] = useState(false);
  const [profile, setProfile] = useState(false);
  const [weatherBadge, setWeatherBadge] = useState<{ temp?: number; state: string; level?: string }>();
  const scenario = useOperations(state => state.scenario);
  const preferences = useOperations(state => state.preferences);
  const hydrated = useOperations(state => state.hydrated);
  const connectionError = useOperations(state => state.connectionError);
  const toast = useOperations(state => state.toast);
  const notify = useOperations(state => state.notify);
  const runSwarm = useOperations(state => state.runSwarm);
  const markRead = useOperations(state => state.markRead);
  const startTour = useInterface(state => state.startTour);
  const select = useInterface(state => state.select);
  const clearFocus = useInterface(state => state.clearFocus);
  const router = useRouter();
  const unread = scenario.alerts.filter(alert => !alert.read);
  const operation = scenario.incidents.find(incident => incident.id === preferences.operationId);
  const active = workspaceLinks.find(entry => entry.path === canonicalPath);
  const activeLabel = active?.label ?? legacyPathLabels[path] ?? "Workspace";

  useEffect(() => {
    const sync = () => { if (!document.hidden) void useOperations.getState().sync(); };
    void useOperations.getState().sync();
    let last = 0;
    const timer = window.setInterval(() => {
      const running = useOperations.getState().scenario.workflows?.some(entry => entry.stages && ["Queued", "Running", "Analysing", "Coordinating", "Validating", "Replanning"].includes(entry.status));
      if (running || Date.now() - last >= SWARM_POLL_IDLE_MS) { last = Date.now(); sync(); }
    }, SWARM_POLL_ACTIVE_MS);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  useEffect(() => {
    if (!hydrated || !preferences.operationId) return;
    const controller = new AbortController();
    const pollWeather = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/intelligence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ action: "weather", incidentId: preferences.operationId }),
        });
        if (!res.ok) return;
        const data = await res.json() as { weather?: { state: string; current?: { temperature_2m: number } }; risk?: { level: string } };
        if (!controller.signal.aborted && data.weather) {
          setWeatherBadge({ temp: data.weather.current?.temperature_2m, state: data.weather.state, level: data.risk?.level });
        }
      } catch { /* Keep last weather reading */ }
    };
    void pollWeather();
    const timer = window.setInterval(() => void pollWeather(), WEATHER_CACHE_TTL_MS);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [hydrated, preferences.operationId]);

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
    <aside className="sidebar" aria-label="Primary sidebar">
      <div className="sidebar-brand">
        <Link href="/" className="brand" title="Saarthi — Guiding relief through uncertainty" onClick={() => { setMobile(false); clearFocus(); }}>
          <BrandMark /><span className="brand-copy"><strong>Saarthi</strong><small>Emergency Logistics</small></span>
        </Link>
        <IconButton className="mobile-close" label="Close navigation" onClick={() => setMobile(false)}><X size={18} /></IconButton>
      </div>
      <nav className="navigation" aria-label="Main navigation">
        {navigation.map(group => <div className="nav-group" key={group.title}>
          <div className="nav-heading">{group.title}</div>
          {group.items.map(({ label, path: href, icon: Icon }) => <Link key={href} href={href} title={label} aria-current={canonicalPath === href ? "page" : undefined} onClick={() => { setMobile(false); clearFocus(); }}>
            <Icon size={17} strokeWidth={1.75} aria-hidden /><span>{label}</span>
            {href === "/reports" && unread.length > 0 && <small aria-hidden="true" className="nav-count">{unread.length}</small>}
            {href === "/plans" && scenario.orders.filter(o => o.status === "Pending approval").length > 0 && (
              <small aria-hidden="true" className="nav-count">{scenario.orders.filter(o => o.status === "Pending approval").length}</small>
            )}
          </Link>)}
        </div>)}
      </nav>
      <div className="sidebar-footer">
        <button type="button" className="tour-trigger" title="Start Guided Demo" onClick={() => { setMobile(false); startTour(); }}>
          <Play size={16} aria-hidden /><span>Start Guided Demo</span>
        </button>
        <button type="button" className="collapse-link" title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <PanelLeftOpen size={16} aria-hidden /> : <PanelLeftClose size={16} aria-hidden />}<span>Collapse sidebar</span>
        </button>
      </div>
    </aside>
    <div className="main-shell">
      <header className="topbar" aria-label="Workspace header" inert={!hydrated}>
        <IconButton className="mobile-menu" label="Open navigation" onClick={() => setMobile(true)}><Menu size={20} /></IconButton>
        <div className="top-operation">
          <span className="top-operation-icon"><OperationIcon size={16} aria-hidden /></span>
          <span>{operation?.id === "INC-2401" ? `${operationName}: ${operation.name}` : operation?.name ?? operationName}</span>
        </div>
        <span className={`top-operational ${connectionError ? "is-error" : ""}`}>
          <i /> {connectionError ? "Reconnecting" : hydrated ? "Database synced" : "Connecting"}
        </span>
        {weatherBadge && <span className="top-operational" title={`Continuous Open-Meteo weather monitor (${weatherBadge.state})`}>
          <CloudRain size={13} aria-hidden /> {weatherBadge.temp !== undefined ? `${weatherBadge.temp}°C` : "Weather"} · {weatherBadge.level ?? weatherBadge.state}
        </span>}
        <div className="top-spacer" />
        <Badge tone="amber"><FlaskConical size={12} aria-hidden /> Simulated Exercise</Badge>
        <button className="global-search" type="button" title="Search operations (Ctrl+K)" aria-keyshortcuts="Control+K Meta+K" onClick={() => setSearch(true)}>
          <Search size={15} aria-hidden /><span>Search operations</span><kbd aria-hidden="true">Ctrl K</kbd>
        </button>
        {preferences.notifications && <>
          <IconButton className="top-critical" label="Critical alerts" onClick={() => router.push("/reports?tab=alerts&severity=Critical")}>
            <CircleAlert size={18} />{unread.some(alert => alert.severity === "Critical") && <i />}
          </IconButton>
          <IconButton className="top-notifications" label="Notifications" onClick={() => setInbox(true)}>
            <Bell size={18} />{unread.length > 0 && <i />}
          </IconButton>
        </>}
        <Clock />
        <div className="profile-wrap">
          <button type="button" className="profile-button" aria-label="Operator profile menu" aria-expanded={profile} onClick={() => setProfile(!profile)}>
            <span>OP</span><ChevronDown size={12} />
          </button>
          {profile && <div className="profile-menu">
            <strong>Demo Operator</strong>
            <small>Emergency logistics control</small>
            <Link href="/help" onClick={() => setProfile(false)} style={{ marginBottom: 8 }}>Help & Guide</Link>
            <Link href="/settings" onClick={() => setProfile(false)}><Settings2 size={14} /> Settings</Link>
          </div>}
        </div>
        <Button className="top-run" aria-label="Generate AI Response Plan" title="Analyse the current emergency and generate a coordinated relief plan" variant="primary"
          onClick={() => { void runSwarm(); clearFocus(); router.push("/ai"); }}>
          <Zap size={15} aria-hidden /><span>Generate Plan</span>
        </Button>
      </header>
      <main className="workspace" id="main-content" aria-busy={!hydrated}>
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/">Operations Overview</Link>
          {canonicalPath !== "/" && <><ChevronRight size={13} aria-hidden /><span aria-current="page">{activeLabel}</span></>}
        </nav>
        {connectionError && <p className="notice warning-notice workspace-panel" role="status">{connectionError}{hydrated && " Displaying the last confirmed snapshot."}</p>}
        {hydrated ? children : <div className="workspace-loading" role="status">Loading emergency operation data…</div>}
      </main>
    </div>
    <GlobalSearch open={search} close={() => setSearch(false)} />
    <Modal open={inbox} onClose={() => setInbox(false)} title="Notifications" description={`${unread.length} unread operational alerts`} drawer>
      <div className="dialog-body">
        <div className="inline-actions">
          <Button onClick={() => void markRead()} disabled={!unread.length}>Mark all as read</Button>
          <Link className="button button-ghost" href="/reports?tab=alerts" onClick={() => setInbox(false)}>View all activity & alerts</Link>
        </div>
        <div className="inbox-list">{scenario.alerts.slice(0, 10).map(alert => <button key={alert.id} type="button" className="inbox-entry" onClick={() => { void markRead(alert.id); select("/reports", alert.id); router.push("/reports?tab=alerts"); setInbox(false); }}>
          <span><strong>{alert.title}</strong><small>{alert.category} · {formatTime(alert.time)} IST</small></span>{!alert.read && <i />}
        </button>)}</div>
      </div>
    </Modal>
    <EditorDialog />
    <SimulationDialog />
    <GuidedTourOverlay />
    <div className="toast-region" role="status">{toast && <div className="toast"><span className="status-dot" />{toast}<IconButton label="Dismiss message" onClick={() => notify("")}><X size={15} /></IconButton></div>}</div>
  </div>;
}
