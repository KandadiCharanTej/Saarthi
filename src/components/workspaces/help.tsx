"use client";

import { BookOpen, Compass, HelpCircle, Layers, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, PageHeader, Panel, SearchBox } from "@/components/ui/primitives";
import { GuidedDemo } from "./guided-demo";

const faqs = [
  {
    q: "What is Saarthi?",
    a: "Saarthi is an Autonomous Emergency Response & Logistics Platform — guiding relief through uncertainty. Named after the Sanskrit word for charioteer (inspired by Krishna guiding Arjuna in the Mahabharata), Saarthi guides emergency responders by coordinating relief needs, suppliers, vehicles, routes, and seven collaborative AI specialists in one workspace.",
  },
  {
    q: "Who is it for?",
    a: "It is designed for emergency operations coordinators, disaster logistics planners, dispatch supervisors, and hackathon judges evaluating collaborative multi-agent AI under human oversight.",
  },
  {
    q: "What problem does it solve?",
    a: "During disasters, conditions change every hour—demand spikes, roads flood, and vehicles break down. Instead of juggling spreadsheets, maps, and disconnected tools, Saarthi brings live situational awareness, collaborative AI planning, and human-approved execution into one workspace.",
  },
  {
    q: "How does an emergency operation begin?",
    a: "Start in Operations Overview or Active Emergencies. You can explore the pre-loaded Hyderabad flood exercise (Operation SafeReach) or click Create New Emergency to register a new incident, severity, and affected areas.",
  },
  {
    q: "How are requirements identified?",
    a: "Relief camps log their needed supplies (water, food packets, medicines, first-aid kits, blankets, shelter kits, hygiene kits) in Relief Requests. The Demand Planner calculates urgency scores based on incident severity, camp occupancy, waiting time, deadlines, and stock shortages.",
  },
  {
    q: "How are supplies selected?",
    a: "The Supply Finder checks every supplier warehouse that is marked available and reachable. It calculates unreserved stock (total stock minus stock already reserved for approved orders) and ranks suppliers by available quantity, distance to the camp, and reliability.",
  },
  {
    q: "How are vehicles assigned?",
    a: "The Fleet Coordinator filters for vehicles that are Available or Delivered, checks payload capacity (kg) against the total order weight, and enforces compatibility rules (for example, Ambulances only carry medicines and first-aid kits).",
  },
  {
    q: "How are routes evaluated?",
    a: "The Route Planner evaluates road corridors using OSRM road geometry (when reachable) and a simulated Hyderabad road network fallback. Every route is checked against active road restrictions before being proposed. Routes are estimates and are never guaranteed safe without field verification.",
  },
  {
    q: "How do AI agents collaborate?",
    a: "Seven specialists execute in sequence: Weather Analyst → Emergency Analyst → Demand Planner → Supply Finder → Fleet Coordinator → Route Planner → Relief Coordinator, followed by the Plan Validator. Each specialist reads authoritative tool outputs and passes structured handovers to the next. If Gemini is configured, it reviews and enriches the findings; otherwise, the deterministic engine completes the exact same workflow reliably.",
  },
  {
    q: "How are orders approved?",
    a: "AI specialists never reserve stock or dispatch vehicles on their own. Proposed orders appear in Response Plans with status 'Pending approval'. An operator must click Approve Plan to reserve stock, then assign a vehicle and confirm dispatch separately.",
  },
  {
    q: "What happens when a road closes?",
    a: "When a road becomes blocked in Crisis Simulator, any active delivery using that corridor is marked 'Replanning required' and its GPS position is frozen. The Route Planner and Relief Coordinator automatically calculate a diversion route and present a before-and-after comparison for your approval.",
  },
  {
    q: "What happens when a supplier runs out of stock or becomes unavailable?",
    a: "Unissued orders tied to an unavailable supplier are placed into 'Replanning required'. Already-dispatched cargo remains in transit, while the Supply Finder searches for backup warehouses with enough available stock for unissued orders.",
  },
  {
    q: "How does automatic replanning work?",
    a: "Triggers such as road closures, vehicle breakdowns, supplier unavailability, or weather risk changes automatically queue a targeted subset of AI specialists to recalculate affected shipments and publish a revised comparison awaiting operator approval.",
  },
  {
    q: "How do deliveries finish?",
    a: "After an order is approved, assigned a vehicle, and dispatched, simulated GPS tracking advances it along the route. Once it arrives (or whenever confirmed by the operator), clicking Confirm Delivery marks the order Delivered, updates camp fulfilment progress, and releases the vehicle back to Delivered/available status.",
  },
  {
    q: "Which information is live vs. simulated?",
    a: "Live: Open-Meteo weather forecasts, OSRM road geometry (when reachable), OpenStreetMap/Stadia map tiles, Gemini AI analysis (when GEMINI_API_KEY is configured), and SQLite database persistence. Simulated: Incident scenarios, camp populations, supplier stock numbers, vehicle GPS movement, road closures, and dispatch records.",
  },
  {
    q: "How do I reset and repeat the demo?",
    a: "Click Reset Demo in Settings or AI Coordination and confirm. This restores the initial Operation SafeReach dataset cleanly.",
  },
];

const pageGuide = [
  { name: "Operations Overview", path: "/", purpose: "Map-first situational picture, 7-stage progress bar, urgent shortages, and your single recommended next action." },
  { name: "Active Emergencies", path: "/emergencies", purpose: "Create or switch emergencies and manage each incident end-to-end across Situation, Requirements, Response Plan, Deliveries, and Activity tabs." },
  { name: "Response Plans", path: "/plans", purpose: "Review plain-English AI delivery proposals, approve or reject plans, assign vehicles, dispatch, and confirm deliveries." },
  { name: "Relief Requests", path: "/requests", purpose: "Inspect camp supply needs, see what is allocated vs. missing, add/edit requests, and trigger AI allocation for a specific request." },
  { name: "Suppliers & Inventory", path: "/suppliers", purpose: "Check total, reserved, available, and low stock across regional warehouses and adjust stock levels." },
  { name: "Fleet & Deliveries", path: "/fleet", purpose: "Track vehicle availability, payload capacities, cargo orders, and simulated GPS playback on a live map." },
  { name: "Routes & Map", path: "/routes", purpose: "Explore all map layers, calculate OSRM or simulated corridors between any warehouse and camp, and inspect road restrictions." },
  { name: "AI Coordination", path: "/ai", purpose: "Run the 7 collaborative AI specialists, see what each agent discovered in plain English, and inspect technical handovers." },
  { name: "Crisis Simulator", path: "/simulator", purpose: "Test disruptions (blocked road, vehicle breakdown, stock shortage, demand surge), preview what-if impacts, and approve revised plans." },
  { name: "Reports & Activity", path: "/reports", purpose: "View supply-vs-demand charts, delivery performance, operational alerts, and the complete audit log." },
  { name: "Settings", path: "/settings", purpose: "Switch active emergency, toggle compact tables/notifications, verify live integrations, and reset the demo." },
];

const featureDirectory = [
  { name: "Create New Emergency", where: "Operations Overview / Active Emergencies", action: "Registers a new incident with location, severity, and affected areas." },
  { name: "Add / Edit Relief Request", where: "Relief Requests / Active Emergencies", action: "Logs camp supply quantities, priorities, and deadlines." },
  { name: "Run AI Coordination", where: "Top bar / AI Coordination", action: "Runs the 7 specialists to analyse the emergency and propose validated relief orders." },
  { name: "Approve Response Plan", where: "Response Plans", action: "Reserves supplier warehouse stock so vehicles can be assigned and dispatched." },
  { name: "Assign Vehicle & Dispatch", where: "Response Plans", action: "Matches a compatible vehicle, issues reserved stock once, and enables GPS tracking." },
  { name: "Simulated GPS Controls", where: "Fleet & Deliveries / Crisis Simulator", action: "Starts, pauses, resets, or speeds up (1×–120×) simulated vehicle movement." },
  { name: "Calculate Road Routes", where: "Routes & Map", action: "Queries OSRM road geometry (with simulated network fallback) while avoiding active closures." },
  { name: "Preview What-If Scenario", where: "Crisis Simulator", action: "Calculates the impact of a disruption on a separate snapshot without saving changes." },
  { name: "Simulate Road Blockage", where: "Crisis Simulator", action: "Closes an active corridor and triggers autonomous AI replanning for affected deliveries." },
  { name: "Approve Revised Plan", where: "Crisis Simulator / Response Plans", action: "Applies the diversion route or replacement vehicle and resumes delivery." },
  { name: "Confirm Delivery", where: "Response Plans", action: "Marks an in-transit order Delivered, updates camp fulfilment, and releases the vehicle." },
  { name: "Reset Demo", where: "Settings / AI Coordination", action: "Restores the SafeReach demonstration database to its initial seeded state." },
];

export function HelpGuide() {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const filteredFaqs = faqs.filter(item => !q || `${item.q} ${item.a}`.toLowerCase().includes(q));
  const filteredPages = pageGuide.filter(item => !q || `${item.name} ${item.purpose}`.toLowerCase().includes(q));
  const filteredFeatures = featureDirectory.filter(item => !q || `${item.name} ${item.where} ${item.action}`.toLowerCase().includes(q));

  return <>
    <PageHeader
      title="Help & Guide"
      description="Plain-English guide to Saarthi, what every page and button does, and what is live vs. simulated."
      action={<GuidedDemo />}
    />

    <div className="notice workspace-panel">
      <Compass size={18} />
      <div style={{ flex: 1 }}>
        <strong>About Saarthi — Guiding relief through uncertainty</strong>
        <p>Inspired by the charioteer who steers through complexity and uncertainty, Saarthi coordinates supplies, vehicles, routes, and seven AI specialists under human approval. Start the 12-step Guided Demo to see the full workflow in action.</p>
      </div>
      <Link href="/" className="button button-secondary">Return to Overview</Link>
    </div>

    <div className="workspace-panel" style={{ maxWidth: 460 }}>
      <SearchBox value={query} onChange={setQuery} placeholder="Search questions, pages, or features…" label="Search help guide" />
    </div>

    <div className="help-grid workspace-panel">
      <Panel title={<><HelpCircle size={17} /> How Saarthi Works</>} subtitle="Answers in plain English">
        <div className="panel-content faq-list">
          {filteredFaqs.map((item, idx) => (
            <details key={item.q} className="faq-item" open={idx < 2 || Boolean(q)}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
          {!filteredFaqs.length && <p className="muted">No help topics matched your search.</p>}
        </div>
      </Panel>

      <div className="workspace-stack">
        <Panel title={<><Compass size={17} /> Page-by-Page User Guide</>} subtitle="Every workspace and its purpose">
          <div className="panel-content">
            <ul className="plain-list">
              {filteredPages.map(page => <li key={page.path}>
                <span>
                  <Link href={page.path} className="record-link">{page.name}</Link>
                  <small className="block">{page.purpose}</small>
                </span>
              </li>)}
            </ul>
          </div>
        </Panel>

        <Panel title={<><Layers size={17} /> Feature Directory</>} subtitle="Every implemented action and where to find it">
          <div className="panel-content">
            <ul className="plain-list">
              {filteredFeatures.map(feat => <li key={feat.name}>
                <span>
                  <strong>{feat.name}</strong> <Badge tone="muted">{feat.where}</Badge>
                  <small className="block">{feat.action}</small>
                </span>
              </li>)}
            </ul>
          </div>
        </Panel>

        <Panel title={<><ShieldCheck size={17} /> Live vs. Simulated Data Summary</>}>
          <div className="panel-content">
            <ul className="plain-list">
              <li><span><strong>Open-Meteo weather forecasts</strong><small className="block">Current temperature, rain, wind, and 24-hour forecast</small></span><Badge tone="teal">Live API</Badge></li>
              <li><span><strong>OSRM road geometry & OSM map</strong><small className="block">Real Hyderabad road shapes with simulated fallback</small></span><Badge tone="teal">Live + Fallback</Badge></li>
              <li><span><strong>Gemini AI specialist review</strong><small className="block">Optional contextual analysis when API key is set</small></span><Badge tone="sky">Live when configured</Badge></li>
              <li><span><strong>Incidents, stock, GPS & closures</strong><small className="block">Operation SafeReach fictional exercise data in SQLite</small></span><Badge tone="amber">Simulated Exercise</Badge></li>
            </ul>
            <div className="inline-actions" style={{ marginTop: 12 }}>
              <Link href="/settings" className="button button-secondary"><BookOpen size={14} /> Check integration status in Settings</Link>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  </>;
}
