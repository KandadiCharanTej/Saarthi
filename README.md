# Saarthi

**Guiding relief through uncertainty.**  
*Autonomous Emergency Response & Supply Chain Logistics Platform.*

[![Next.js 16](https://img.shields.io/badge/Next.js-16-172033?style=flat-square&logo=next.js)](https://nextjs.org/)
[![Google Gemini](https://img.shields.io/badge/Google%20Gemini-3.1%20Flash%20Lite-2563EB?style=flat-square&logo=google-gemini)](https://ai.google.dev/)
[![Google Cloud Run](https://img.shields.io/badge/Google%20Cloud%20Run-Ready-15803D?style=flat-square&logo=google-cloud)](https://cloud.google.com/run)
[![SQLite](https://img.shields.io/badge/SQLite-Transactional-0369A1?style=flat-square)](https://nodejs.org/api/sqlite.html)

**Saarthi** is an AI-powered emergency operations and disaster supply-chain platform built by **Kandadi Charan Tej** for **PromptWars × NIAT-Aurora** (*Autonomous Emergency Response & Supply Chain Logistics Swarm*).

Inspired by Krishna's role as Arjuna's charioteer (*Saarthi*) in the Mahabharata—symbolising calm guidance, strategic clarity, and coordination under uncertainty—Saarthi guides emergency responders through every stage of a crisis: assessing impact, ranking camp requirements, locating warehouse stock, matching delivery vehicles, evaluating road corridors, and autonomously replanning when roads flood or vehicles break down, while keeping final approval firmly with the human operator.

The built-in demonstration uses the fictional Hyderabad flood exercise **Operation SafeReach** (`INC-2401`).

---

## Why Saarthi Stands Out

- **Guided 7-Stage Operational Workflow:** Connects *Emergency → Requirements → Response Planning → Review → Approval → Delivery → Completion* in one cohesive light-theme workspace instead of disconnected admin tables.
- **Seven Collaborative AI Specialists + Validator:** Weather Analyst, Emergency Analyst, Demand Planner, Supply Finder, Fleet Coordinator, Route Planner, Relief Coordinator, and Plan Validator pass persisted structured handovers (`AgentMessage`) with bounded Gemini contextual analysis and strict deterministic validation.
- **Zero-Hallucination Guardrails:** Gemini reviews bounded tool facts and can flag proposals (`holdProposals`), while deterministic services exclusively compute quantities, stock reservations, vehicle payload limits, and route geometry.
- **Autonomous Disruption Replanning:** Blocking a road, disabling a warehouse, or reporting a vehicle breakdown freezes simulated GPS, flags impacted shipments (`Replanning required`), triggers targeted AI reassessment (`route` + `logistics`), and presents a **Before & After Plan Comparison** for human approval.
- **What-If Impact Preview:** Operators can test disruptions against an isolated scenario clone without modifying live operational records.
- **Transparent Live vs. Simulated Data:** Clearly distinguishes live external APIs (Open-Meteo, OSRM, Google Gemini, OpenStreetMap/Stadia) from simulated exercise data (incidents, inventory, GPS playback, road closures).

---

## System Architecture

```mermaid
flowchart LR
    UI["Saarthi Light-Theme UI<br/>(Next.js 16 · Leaflet · Recharts)"] <-->|"ETag · If-Match · Idempotency-Key"| API["Validated Operations & Intelligence APIs"]
    API <--> DB["Transactional SQLite<br/>(Revisions · Reservations · Audit Log)"]
    API --> DET["Deterministic Planning Engines<br/>(Demand · Stock · Fleet · Dijkstra Routing)"]
    API --> OWM["Open-Meteo Weather API (Live + Cache)"]
    API --> OSRM["OSRM Road Geometry (Live + Fallback)"]
    DET --> SWARM["7-Specialist AI Pipeline"]
    SWARM <--> GEM["Google Gemini SDK (@google/genai)"]
    SWARM --> VAL["Plan Validator & Constraint Checks"]
    VAL -->|"Pending approval"| OP["Human Operator Approval & Dispatch"]
```

### Multi-Agent Collaboration Pipeline

```mermaid
flowchart LR
    W["1. Weather Analyst<br/>(weather)"] --> A["2. Emergency Analyst<br/>(assessment)"]
    A --> D["3. Demand Planner<br/>(demand)"]
    D --> S["4. Supply Finder<br/>(supplier)"]
    S --> F["5. Fleet Coordinator<br/>(fleet)"]
    A --> R["6. Route Planner<br/>(route)"]
    F --> R
    S --> L["7. Relief Coordinator<br/>(logistics)"]
    R --> L
    L --> O["8. Plan Validator<br/>(orchestrator)"]
    O -->|"Validated proposals"| H["Response Plans Queue"]
```

---

## Navigation & Workspaces

| Group | Workspace | Route | Purpose |
| --- | --- | --- | --- |
| **Overview** | Operations Overview | `/` | Map-first situational view, 7-stage progress bar, urgent shortages, and next recommended action |
| **Emergency Response** | Active Emergencies | `/emergencies` | Incident register and 5-tab per-emergency workspace (*Situation, Requirements, Response Plan, Deliveries, Activity*) |
| **Emergency Response** | Response Plans | `/plans` | Plain-English AI delivery proposals, human approvals, vehicle assignment, dispatch, and delivery completion |
| **Logistics** | Relief Requests | `/requests` | Camp supply requirements, allocated vs. missing quantities, urgency scores, and AI allocation |
| **Logistics** | Suppliers & Inventory | `/suppliers` | Warehouse directory, total/reserved/available/low stock breakdown, and atomic stock adjustments |
| **Logistics** | Fleet & Deliveries | `/fleet` | Vehicle capacities, cargo orders, simulated GPS playback (`1×–120×`), and live tracking map |
| **Logistics** | Routes & Map | `/routes` | Interactive GIS layers, OSRM/simulated corridor calculation, and route restrictions |
| **Intelligence** | AI Coordination | `/ai` | 7-specialist collaborative pipeline, plain-English discoveries, and expandable technical handovers |
| **Intelligence** | Crisis Simulator | `/simulator` | Interactive disruption testing, what-if previews, and before/after replanning approval |
| **Intelligence** | Reports & Activity | `/reports` | Supply vs. demand charts, delivery performance, alert log, and chronological audit trail |
| **System** | Help & Guide | `/help` | Searchable plain-English FAQ, page-by-page user guide, and feature directory |
| **System** | Settings | `/settings` | Active emergency switcher, display preferences, integration health, and **Reset Demo** |

---

## Live vs. Simulated Data

| Component | Source | Behaviour |
| --- | --- | --- |
| **Google Gemini** | Live (`@google/genai`, `gemini-3.1-flash-lite`) | Contextual specialist review & what-if tradeoff explanations when `GEMINI_API_KEY` is configured; deterministic fallback on timeout/unavailability |
| **Weather Data** | Live ([Open-Meteo API](https://open-meteo.com/)) | Current temperature, rain rate, wind, and 24-hour forecast with 5-minute in-memory caching and risk-escalation triggers |
| **Road Routing** | Live ([OSRM](https://routing.openstreetmap.de/about.html)) + Fallback | Real road geometry checked against active closures; falls back to Dijkstra shortest-path search on a simulated Hyderabad graph |
| **Map Basemap** | Live (Stadia Maps / OpenStreetMap) | Light GIS basemap tiles (`alidade_smooth` on localhost, standard OSM tiles in deployment) |
| **Operational Persistence** | Live (`node:sqlite`) | Transactional SQLite database with revision checks (`If-Match`), idempotency keys, and single-issue stock deduction |
| **Scenario & Telemetry** | **Simulated Exercise** | Operation SafeReach incidents, camp occupancies, warehouse stock, road closures, vehicle GPS movement, and dispatches are simulated |

---

## Problem-Statement Traceability Matrix

| Official Requirement | Implemented Functionality | Source File(s) | Function / API | Verification Test | Data Source & Known Limitations |
| --- | --- | --- | --- | --- | --- |
| **Continuous weather monitoring** | Periodic background polling across all workspaces (5-min TTL), risk classification, alert generation, automatic AI reassessment | [weather.ts](src/server/services/weather.ts), [shell.tsx](src/components/layout/shell.tsx), [weather-panel.tsx](src/components/workspaces/weather-panel.tsx), [intelligence/route.ts](src/app/api/intelligence/route.ts) | `getWeather`, `weatherRisk`, `recordWeatherRisk`, `POST /api/intelligence` | `tests/adaptation.test.ts` | **Live:** Open-Meteo API with in-memory cache; risk thresholds configurable via env. Falls back to last cached reading or exercise bulletin if offline. |
| **Vehicle location monitoring** | Continuous simulated GPS interpolation (`1×–120×`), pause/resume/reset, validated telemetry ingestion, automatic closure detection, breakdown handling | [tracking.ts](src/lib/tracking.ts), [execute.ts](src/server/services/execute.ts), [gps-panel.tsx](src/components/workspaces/gps-panel.tsx), [fleet.tsx](src/components/workspaces/fleet.tsx) | `activeTracks`, `track`, `changeClock`, `reportTelemetry`, `POST /api/operations/telemetry` | `tests/adaptation.test.ts`, `tests/operations.test.ts` | **Simulated:** Vehicle GPS coordinates interpolate along assigned corridors from the shared scenario clock or telemetry pings. No live hardware GPS feed connected. |
| **Regional supply discovery** | Supplier directory, total vs. reserved vs. available stock math, geographic proximity + reliability ranking, multi-supplier splitting, shortage detection | [operations.ts](src/lib/operations.ts), [planning.ts](src/lib/planning.ts), [suppliers.tsx](src/components/workspaces/suppliers.tsx) | `stockLevels`, `rankSuppliers`, `optimise`, `GET /api/operations/recommendations` | `tests/operations.test.ts` | **Simulated:** Supplier stock counts and reliability scores are exercise records persisted in SQLite. |
| **Intelligent route planning** | OSRM external road geometry checked against active closures, Dijkstra fallback on Hyderabad graph, route comparison, explicit unreachable handling | [external-routing.ts](src/server/services/external-routing.ts), [routing.ts](src/lib/routing.ts), [routes.tsx](src/components/workspaces/routes.tsx) | `externalRouting.plan`, `candidateRoutes`, `bestRoute`, `routeFeasible`, `POST /api/operations/routes` | `tests/adaptation.test.ts`, `tests/operations.test.ts` | **Live + Simulated:** OSRM road geometry is live when reachable; road closures and fallback road graph are simulated. Routes are estimates and never guaranteed physically safe. |
| **Autonomous relief coordination** | 7-stage end-to-end workflow, demand scoring, vehicle/route matching, atomic stock reservation, single-issue dispatch, delivery completion, autonomous replanning | [coordination.ts](src/server/services/coordination.ts), [orders.ts](src/server/services/orders.ts), [replanning.ts](src/lib/replanning.ts), [workflow-stage.ts](src/lib/workflow-stage.ts) | `runCoordination`, `changeOrderState`, `replan`, `approveRevisedPlan`, `POST /api/operations` | `tests/operations.test.ts` | **Live DB / Simulated Ops:** State transitions and reservations are atomic in SQLite; incidents and dispatches are simulated. Human approval required before stock reservation and dispatch. |
| **Collaborative multi-agent system** | 7 sequential specialists + Plan Validator passing persisted `AgentMessage` handovers, bounded Gemini contextual review, deterministic validation & fallback | [swarm-agents.ts](src/server/services/swarm-agents.ts), [swarm.ts](src/server/services/swarm.ts), [gemini.ts](src/server/services/gemini.ts), [swarm.tsx](src/components/workspaces/swarm.tsx) | `executeSwarm`, `triggerFor`, `validateProposals`, `recommend` | `tests/swarm.test.ts` | **Live Gemini + Fallback:** Uses `@google/genai` (`gemini-3.1-flash-lite`) when `GEMINI_API_KEY` is configured; deterministic fallback protects against timeouts/503s or invalid citations. |

---

## Quick Start (Local Development)

Requires **Node.js 24+** (`node:sqlite`).

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The SQLite database auto-migrates and seeds on first start (override path with `RELIEFSWARM_DB_PATH`).

Optional `.env.local` settings (see [.env.example](.env.example)):
- `GEMINI_API_KEY` — Enables live Gemini contextual review (`GEMINI_MODEL` defaults to `gemini-3.1-flash-lite`, `GEMINI_TIMEOUT_MS` defaults to `12000`).
- `PUBLIC_DEMO=1` — Isolates each browser session in an expiring in-memory SQLite instance with rate limits.

### Quality & Test Commands

```sh
npm run typecheck   # TypeScript strict check
npm run lint        # ESLint (Next.js + React + TypeScript rules)
npm test            # 23 automated unit & integration tests
npm run build       # Production Next.js standalone build
```

---

## Three-Minute Judge Demonstration

1. **Operations Overview (`/`):** Show the light-theme map-first workspace, **7-Stage Workflow Stepper**, and **Current Situation & Next Action** panel (or click **Start Guided Demo**).
2. **AI Coordination (`/ai`):** Click **Generate Plan** (or **Run AI Coordination**) to watch the 7 specialists execute sequentially and inspect a specialist's discoveries and uncertainty.
3. **Response Plans (`/plans`) & Fleet (`/fleet`):** Approve a proposed order (reserves stock), assign a compatible vehicle, click **Confirm simulated dispatch** (issues stock once), and start **Simulated GPS tracking** at `60×` on `/fleet`.
4. **Crisis Simulator (`/simulator`):** Select **A road becomes blocked** on the active route, watch autonomous replanning freeze GPS and produce a **Before & After Plan Comparison**, then click **Approve Revised Plan**.
5. **Completion (`/plans` & `/reports`):** Click **Confirm delivery** to complete the shipment and update camp fulfilment and the audit log.

---

## Google Cloud Run Deployment

Saarthi ships with a multi-stage [Dockerfile](Dockerfile) (`node:24-bookworm-slim`, Next.js standalone output, `PORT=8080`, `PUBLIC_DEMO=1`) and `/api/health` readiness check. Note: existing repository, package name, and Cloud Run resource names are retained to preserve deployment compatibility.

```sh
# Local container verification
docker build -t reliefswarm .
docker run --rm -p 127.0.0.1:8080:8080 reliefswarm
```

```bash
# Deploy to Google Cloud Run (confirm project & billing first)
gcloud run deploy reliefswarm --source . --region asia-south1 \
  --allow-unauthenticated --max-instances 1 --memory 512Mi --timeout 120 \
  --no-cpu-throttling --set-env-vars PUBLIC_DEMO=1 --port 8080
```

Attach `GEMINI_API_KEY` securely via Google Cloud Secret Manager (`--update-secrets GEMINI_API_KEY=reliefswarm-gemini:latest`).

---

## Documentation Index

- [FEATURE_GUIDE.md](FEATURE_GUIDE.md) — Plain-English explanation of every page, button, dropdown, filter, and control.
- [WORKFLOW_GUIDE.md](WORKFLOW_GUIDE.md) — Beginner-friendly 16-step walkthrough, system diagrams, and 3-minute demo script.
- [JUDGE_AUDIT.md](JUDGE_AUDIT.md) — Strict seven-parameter readiness audit, traceability matrix, test results, and limitations.
- [SUBMISSION.md](SUBMISSION.md) — Brand pitch, LinkedIn post draft, and judge Q&A.
