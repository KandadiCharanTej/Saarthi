"use client";

import { ArrowUpRight, CheckCircle2, CircleAlert, Clock3, Compass, Crosshair, FlaskConical, HelpCircle, ListChecks, MapPin, Plus, Radio, Route, Truck, UsersRound, X, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { OperationsMap } from "@/components/maps/operations-map";
import { Badge, Button, HelpHint, IconButton, PageHeader, Panel, Progress, WorkflowStepper } from "@/components/ui/primitives";
import { GuidedDemo } from "@/components/workspaces/guided-demo";
import { WeatherPanel } from "@/components/workspaces/weather-panel";
import { operationName } from "@/data/scenario";
import { formatDate, formatNumber, formatTime, getResource, metrics, requestProgress } from "@/lib/operations";
import { getOperationWorkflow } from "@/lib/workflow-stage";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";

export function CommandCentre() {
  const scenario = useOperations(state => state.scenario);
  const operationId = useOperations(state => state.preferences.operationId);
  const runSwarm = useOperations(state => state.runSwarm);
  const edit = useInterface(state => state.edit);
  const select = useInterface(state => state.select);
  const welcomeDismissed = useInterface(state => state.welcomeDismissed);
  const dismissWelcome = useInterface(state => state.dismissWelcome);
  const startTour = useInterface(state => state.startTour);
  const router = useRouter();
  const [planning, setPlanning] = useState(false);

  const incident = scenario.incidents.find(entry => entry.id === operationId) ?? scenario.incidents[0];
  const data = metrics(scenario, incident?.id ?? "");
  const workflow = getOperationWorkflow(scenario, incident?.id ?? "");
  const regions = scenario.regions.filter(region => incident?.regionIds.includes(region.id));

  const urgentRequests = scenario.requests
    .filter(req => req.incidentId === incident?.id && requestProgress(scenario, req.id).status !== "Fulfilled")
    .slice(0, 3)
    .map(req => {
      const camp = scenario.camps.find(c => c.id === req.campId);
      const prog = requestProgress(scenario, req.id);
      const first = req.items[0];
      const res = first ? getResource(first.resource) : undefined;
      return {
        id: req.id,
        priority: req.priority,
        summary: `${camp?.name ?? req.campId} needs ${formatNumber(prog.required - prog.delivered)} ${res?.unit ?? "units"} of ${res?.name.toLowerCase() ?? "supplies"}`,
        detail: `${formatNumber(prog.reserved)} allocated · ${formatNumber(Math.max(0, prog.required - prog.delivered - prog.reserved))} still unallocated`,
      };
    });

  const activeRestrictions = scenario.restrictions.filter(r => r.active).length;

  async function triggerPrimaryAction() {
    const kind = workflow.nextAction.kind;
    if (kind === "create-emergency") { edit({ kind: "incident" }); return; }
    if (kind === "add-request") { edit({ kind: "request" }); return; }
    if (kind === "run-ai") {
      setPlanning(true);
      await runSwarm(incident?.id);
      setPlanning(false);
      router.push("/ai");
      return;
    }
    router.push(workflow.nextAction.href);
  }

  return <div className="command-page">
    <PageHeader
      title="Operations Overview"
      description="Live operational map, urgent supply gaps, and guided next steps for the active emergency."
      action={<>
        {welcomeDismissed && <Button variant="ghost" onClick={() => dismissWelcome(false)}><HelpCircle size={15} /> Show intro</Button>}
        <GuidedDemo variant="secondary" />
        <Button onClick={() => edit({ kind: "incident" })}><Plus size={15} /> Create Emergency</Button>
        <Button variant="primary" disabled={planning} onClick={() => void triggerPrimaryAction()}>
          <Zap size={15} /> {planning ? "Analysing…" : workflow.nextAction.label}
        </Button>
      </>}
    />

    {!welcomeDismissed && <section className="welcome-card" aria-label="Welcome to Saarthi">
      <div className="welcome-copy">
        <strong>Saarthi — Guiding relief through uncertainty</strong>
        <p>Autonomous Emergency Response &amp; Logistics Platform. Coordinate essential supplies, delivery vehicles, routes, and collaborative AI planners in one workspace. Currently loaded with the simulated Hyderabad flood exercise ({operationName}) with live weather and optional road routing.</p>
      </div>
      <div className="welcome-actions">
        <Button variant="primary" onClick={() => startTour()}>Explore Demo Emergency</Button>
        <Button onClick={() => edit({ kind: "incident" })}><Plus size={15} /> Create New Emergency</Button>
        <Link href="/help" className="button button-ghost"><HelpCircle size={15} /> How It Works</Link>
        <IconButton label="Dismiss welcome guidance" onClick={() => dismissWelcome(true)}><X size={16} /></IconButton>
      </div>
    </section>}

    {incident && <section className="operation-strip" data-tour="overview-banner" aria-label="Active emergency summary">
      <div className="operation-strip-main">
        <span className="operation-beacon"><Radio size={20} strokeWidth={1.8} /></span>
        <div>
          <div className="operation-kicker">
            <span>Active Emergency</span>
            <span className="operation-code mono">{incident.id}</span>
            <Badge tone="amber"><FlaskConical size={11} /> Simulated Exercise</Badge>
          </div>
          <h2>{incident.name}{incident.id === "INC-2401" && <span> · {operationName}</span>}</h2>
          <div className="operation-meta">
            <span><MapPin size={14} /> {regions.map(r => r.name).join(", ") || `${incident.regionIds.length} regions`}</span>
            <span><Clock3 size={14} /> Updated {formatDate(incident.updated)}, {formatTime(incident.updated)} IST</span>
            <Badge dot>{incident.severity} severity</Badge>
            <Badge tone="sky">Stage {workflow.currentStage.number}: {workflow.currentStage.label}</Badge>
          </div>
        </div>
      </div>
      <div className="banner-end">
        <Badge dot>{incident.status}</Badge>
        <button type="button" className="text-button" onClick={() => { select("/emergencies", incident.id); router.push("/emergencies"); }}>
          Manage emergency <ArrowUpRight size={14} />
        </button>
      </div>
    </section>}

    <WorkflowStepper
      stages={workflow.stages}
      title="7-Stage Emergency Response Workflow"
      activeHint={`Current stage: Stage ${workflow.currentStage.number} (${workflow.currentStage.label})`}
    />

    <section className="overview-metrics" aria-label="Key operational indicators">
      <Link href="/emergencies" className="metric-card">
        <div className="metric-icon sky"><UsersRound size={18} strokeWidth={1.8} /></div>
        <div className="metric-copy">
          <span>People requiring assistance</span>
          <strong>{formatNumber(data.population)}</strong>
          <small>{regions.length} affected {regions.length === 1 ? "area" : "areas"}</small>
        </div>
        <ArrowUpRight className="metric-arrow" size={14} />
      </Link>

      <Link href="/requests?priority=Critical" className="metric-card">
        <div className="metric-icon red"><CircleAlert size={18} strokeWidth={1.8} /></div>
        <div className="metric-copy">
          <span>Critical unmet requests</span>
          <strong>{formatNumber(workflow.stats.criticalUnmet)}</strong>
          <small>{workflow.stats.openRequests} open requests total</small>
        </div>
        <ArrowUpRight className="metric-arrow" size={14} />
      </Link>

      <Link href="/fleet" className="metric-card">
        <div className="metric-icon amber"><Truck size={18} strokeWidth={1.8} /></div>
        <div className="metric-copy">
          <span>Active deliveries</span>
          <strong>{formatNumber(workflow.stats.inTransit)}</strong>
          <small>{workflow.stats.replanningNeeded > 0 ? `${workflow.stats.replanningNeeded} need replanning` : `${data.vehicles.length} vehicles ready or active`}</small>
        </div>
        <ArrowUpRight className="metric-arrow" size={14} />
      </Link>

      <Link href="/reports" className="metric-card">
        <div className="metric-icon teal"><ListChecks size={18} strokeWidth={1.8} /></div>
        <div className="metric-copy">
          <span>Demand fulfilment</span>
          <strong>{data.fulfilment}%</strong>
          <small>{workflow.stats.delivered} deliveries confirmed</small>
        </div>
        <ArrowUpRight className="metric-arrow" size={14} />
        <Progress value={data.fulfilment} label="Demand fulfilment" />
      </Link>
    </section>

    <div className="command-grid workspace-panel">
      <Panel
        className="map-panel"
        title={<><span className="panel-icon sky"><Crosshair size={15} /></span> Operational Situation Map</>}
        subtitle="Toggle layers or click any marker, camp, supplier, vehicle, or route for details"
        action={<Link className="button button-secondary panel-action" href="/routes"><Route size={14} /> Routes & Map <ArrowUpRight size={13} /></Link>}
      >
        <OperationsMap />
      </Panel>

      <Panel title="Current Situation & Next Action" subtitle="What matters right now for this operation">
        <div className="situation-body">
          <div className="situation-block">
            <h3>What is happening</h3>
            <p>{incident?.risk || "Monitoring active conditions."} {activeRestrictions > 0 ? `${activeRestrictions} simulated road ${activeRestrictions === 1 ? "restriction is" : "restrictions are"} active.` : "No active road restrictions."}</p>
          </div>

          <div className="situation-block">
            <h3>Most urgent requirements</h3>
            {urgentRequests.length ? <ul className="plain-list">
              {urgentRequests.map(item => <li key={item.id}>
                <span><Link className="record-link" href="/requests" onClick={() => select("/requests", item.id)}>{item.summary}</Link><small className="block">{item.detail}</small></span>
                <Badge>{item.priority}</Badge>
              </li>)}
            </ul> : <p className="muted">All current camp requirements are fulfilled.</p>}
          </div>

          <div className="situation-block">
            <h3>Available resources & delivery progress</h3>
            <p>
              <strong>{formatNumber(data.inventory)}</strong> unreserved supply units across {scenario.suppliers.filter(s => s.available).length} active suppliers ·{" "}
              <strong>{scenario.vehicles.filter(v => ["Available", "Delivered"].includes(v.status)).length}</strong> vehicles ready ·{" "}
              <strong>{workflow.stats.pendingApproval}</strong> proposals awaiting approval ·{" "}
              <strong>{workflow.stats.inTransit}</strong> deliveries on the road.
            </p>
          </div>

          {workflow.stats.pendingApproval > 0 && <Link href="/plans?status=Pending%20approval" className="approval-highlight">
            <CircleAlert size={16} />
            <span><strong>{workflow.stats.pendingApproval} relief proposals need your approval</strong><small>Review supplier, vehicle, and route before reserving stock</small></span>
            <ArrowUpRight size={16} />
          </Link>}

          <div className="situation-next">
            <div>
              <strong>Recommended next action: {workflow.nextAction.label}</strong>
              <p>{workflow.nextAction.explanation}</p>
              <small>After this: {workflow.nextAction.consequence}</small>
            </div>
            <div className="inline-actions">
              <Button variant="primary" disabled={planning} onClick={() => void triggerPrimaryAction()}>
                <Compass size={15} /> {planning ? "Working…" : workflow.nextAction.label}
              </Button>
              <HelpHint label="Explain this step" text={workflow.nextAction.consequence} />
            </div>
          </div>
        </div>
      </Panel>
    </div>

    <details className="panel workspace-panel">
      <summary className="panel-heading" style={{ cursor: "pointer" }}>
        <div>
          <h2>Live Weather & Quick Record Tools</h2>
          <p>Open-Meteo operational forecast and direct actions to add requests, suppliers, or vehicles</p>
        </div>
        <span className="text-button">Expand details</span>
      </summary>
      <div className="panel-content workspace-stack">
        <div className="inline-actions">
          <Button onClick={() => edit({ kind: "request" })}><ListChecks size={15} /> Add relief request</Button>
          <Button onClick={() => edit({ kind: "supplier" })}><Plus size={15} /> Register supplier</Button>
          <Button onClick={() => edit({ kind: "vehicle" })}><Truck size={15} /> Register vehicle</Button>
          <Button onClick={() => edit({ kind: "order" })}><CheckCircle2 size={15} /> Draft manual order</Button>
        </div>
        <WeatherPanel />
      </div>
    </details>
  </div>;
}
