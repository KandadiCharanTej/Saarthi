# ReliefSwarm AI

Intelligent Coordination. Faster Relief.

ReliefSwarm AI is an emergency operations and relief logistics workspace. The demonstration uses the fictional Hyderabad flood exercise **Operation SafeReach**.

Built by **Kandadi Charan Tej** for **PromptWars × NIAT-Aurora**. The chosen challenge is **Autonomous Emergency Response & Supply Chain Logistics Swarm**. The system coordinates essential supplies during emergencies through weather and vehicle monitoring, supplier discovery, route selection, and collaborative relief-order planning.

During a disruption, shortages, blocked roads, and changing vehicle availability make a previously viable plan obsolete. ReliefSwarm joins those signals in one operator workspace. Specialist agents exchange evidence, deterministic services verify capacity and stock, and an operator approves proposed orders and diversions.

## Architecture

```mermaid
flowchart LR
    Browser["Next.js operator workspace"] --> API["Validated operations API"]
    API --> DB["SQLite scenario, orders, audit"]
    API --> Tools["Demand, inventory, fleet, routing"]
    Weather["Open-Meteo forecast models"] --> Tools
    Routes["OSRM road geometry"] --> Tools
    Tools --> Swarm["Swarm workflow"]
    Swarm <--> Gemini["Gemini contextual review"]
    Swarm --> Validate["Deterministic constraint validation"]
    Validate --> Approval["Operator approval"]
    Approval --> API
```

The interface uses Next.js, React, TypeScript, Tailwind, Radix primitives, Zustand, Leaflet, and Recharts. The server uses Node.js SQLite, Zod, and the official Google Gen AI SDK. Gemini reviews compact tool outputs, contributes decision summaries, and can flag proposals for extra review. Cloud Run packages the full-stack service, and Secret Manager can supply its Gemini key at runtime.

**Agent handover:** Weather Intelligence assesses recorded conditions. Disaster Assessment relates the conditions to affected regions. Demand Prioritisation ranks needs. Supplier Intelligence reviews available stock and alternatives. Fleet Allocation verifies capacity and availability. Route Intelligence checks corridors and closures. Logistics Coordination consolidates proposals. The orchestrator revalidates the final plan and queues it for operator approval.

### Problem-statement traceability

| Requirement | Implementation | Verification |
| --- | --- | --- |
| Weather monitoring | [Weather service](src/server/services/weather.ts), [weather panel](src/components/workspaces/weather-panel.tsx), [swarm](src/server/services/swarm.ts) | [Provider and risk tests](tests/adaptation.test.ts) |
| Vehicle monitoring | [Tracking](src/lib/tracking.ts), [GPS panel](src/components/workspaces/gps-panel.tsx), [map](src/components/maps/leaflet-map.tsx) | [GPS tests](tests/adaptation.test.ts) |
| Supply identification | [Planning](src/lib/planning.ts), [inventory and request metrics](src/lib/operations.ts) | [Allocation tests](tests/operations.test.ts) |
| Route planning | [OSRM adapter](src/server/services/external-routing.ts), [routing graph](src/lib/routing.ts) | [Provider and closure tests](tests/adaptation.test.ts), [route tests](tests/operations.test.ts) |
| Autonomous relief coordination | [Coordination](src/server/services/coordination.ts), [orders](src/server/services/orders.ts), [simulation](src/lib/simulation.ts) | [Order lifecycle and replanning tests](tests/operations.test.ts) |
| Multi-agent collaboration | [Specialists](src/server/services/swarm-agents.ts), [orchestrator](src/server/services/swarm.ts), [monitor](src/components/workspaces/swarm.tsx) | [Workflow, Gemini and review tests](tests/swarm.test.ts) |

## Run locally

Use Node.js 24 or later.

```sh
npm ci
npm run dev
```

Open [the local Command Centre](http://127.0.0.1:3000). Basemap tiles use Stadia Maps and OpenStreetMap data. Stadia serves localhost without credentials and uses domain registration for deployed websites. [Stadia Maps authentication](https://docs.stadiamaps.com/authentication/)

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

## Demonstration workflow

1. Review the active emergency and inspect map layers.
2. Add a relief request, inspect its priority score, then plan allocations from the request or the AI Swarm Centre.
3. Review a proposed order and approve it to reserve stock, then assign a suitable vehicle.
4. Confirm simulated dispatch. This issues reserved stock once. Delivery updates demand fulfilment and releases the fleet assignment.
5. In Crisis Simulation, block the assigned corridor, calculate a feasible diversion, approve it, and continue the shipment.

The app automatically migrates and seeds a local SQLite database. `npm run db:seed` initialises or checks it explicitly. Set `RELIEFSWARM_DB_PATH` to choose another file. Runtime databases are ignored by Git. Normal local mode shares an exercise between clients. Public demo mode isolates each browser in an expiring SQLite session. Settings restores its exercise seed after confirmation.

## Backend and Stage 3 integration

- `src/types/operations.ts` defines the shared records and simulation event types.
- `src/store/operations.ts` loads versioned server snapshots and synchronises visible sessions with conditional requests.
- `src/server/db` defines SQLite migrations, transactions, and the demonstration seed. SQLite foreign keys, quantity checks, and a unique active-vehicle index protect operational records.
- `src/server/services` applies order transitions, inventory controls, coordination, and operational auditing.
- `src/lib/operations.ts` derives stock levels, allocation progress, and analytics from operational records.
- `src/lib/planning.ts` ranks requests, suppliers, and vehicles. It allocates demand greedily against stock, payload, road access, and deadlines. Proposals require approval before stock is reserved.
- `src/lib/routing.ts` runs Dijkstra search on a simulated Hyderabad road graph and checks active closures. Distances represent graph segments, with separate straight-line estimates in recommendation views.
- `src/lib/agents.ts` defines the agent provider contract and the deterministic demonstration workflow.
- `src/lib/integrations.ts` defines the weather, assessment, routing, and fleet position interfaces.
- `src/lib/simulation.ts` applies exercise events, flags impacted orders, and prepares reviewable diversions and replacement vehicle assignments.
- `/api/status` exposes server configuration flags. Optional server environment placeholders are in `.env.example`.

The `/api/operations` namespace serves the versioned scenario, entity collections, dashboard, demand assessment, supplier and fleet recommendations, allocation previews, route generation, simulation, and workflow creation. Mutations validate input, accept an optional `Idempotency-Key` UUID, and can reject stale revisions with `If-Match: "scenario-<revision>"`.

## Run the swarm

Open AI Swarm Centre, select an emergency, and run the swarm. Seven specialists exchange persisted handovers. The orchestrator revalidates stock, demand, vehicle assignments, and routes, and submits eligible proposals for human review. Exercise road closures trigger Route Intelligence and Logistics Coordination automatically. Operators approve or reject deliveries in Relief Operations and diversions in Crisis Simulation.

For Gemini mode, set `GEMINI_API_KEY` in `.env.local` and restart the app. `GEMINI_MODEL` defaults to `gemini-3.1-flash-lite`. `GEMINI_TIMEOUT_MS` defaults to 12000. The key stays on the server. Missing credentials and provider failures use a clearly labelled deterministic execution path. The model reviews tool facts and can flag existing candidates for review. Deterministic services control quantities, route geometry, and all database changes.

The local server processes queued runs after responding to API requests. A server interruption can leave an unfinished run, which an operator can cancel and restart. Incidents, closures, telemetry, and dispatch are exercise records.

## Live data and exercise playback

The Command Centre and Disaster Intelligence show Open-Meteo forecast-model data alongside the fictional scenario. Weather readings are cached in server memory. The optional weather thresholds in the environment example adjust application-estimated risk. Risk transitions trigger targeted swarm reviews.

Route Intelligence requests OSRM road geometry from the FOSSGIS service by default. Set OSRM_BASE_URL to use another compatible service. The app caches requests, checks route geometry against simulated closures, and labels the simulated-network fallback. [OSRM service and usage policy](https://routing.openstreetmap.de/about.html)

Select **Start Guided Demo** on the Command Centre. Run the swarm, review its proposals, approve and dispatch, block the assigned corridor, wait for the targeted review, then approve the diversion and confirm receipt. Use **Crisis Simulation** to adjust GPS playback speed, pause, or preview a disruption before applying it. Preview calculations use a separate snapshot.

Use `GET` and `PATCH /api/operations/planning-config` to read or update planning rates and priority weights. Use `POST /api/operations/inventory/<supplier>/adjust` with a resource and a signed delta for atomic stock adjustments.

Local development needs no credentials. `GEMINI_API_KEY` enables Gemini, `GEMINI_MODEL` selects the model, and the environment example documents the optional timeouts, thresholds and provider settings. Operational records from Stage 1 browser storage remain separate from the seeded SQLite database.

## Security, accessibility, and performance

- Server-only API credentials, bounded JSON parsing, Zod schemas, request-origin checks, revision checks, SQLite transactions, and idempotency protect exercise mutations. Public browser sessions have per-session mutation and analysis budgets, a process-wide Gemini budget, and no access to shared planning administration. The simulator performs no external ordering or dispatch.
- Controls expose descriptive names and visible focus. Dialogs manage focus through Radix. Weather and statuses use text labels, charts include summaries, and the map provides a keyboard-accessible location list. GPS updates respect reduced-motion preferences.
- Leaflet loads on demand. A shared simulation clock animates positions without high-frequency writes. Conditional polling, provider caches and lightweight routing keep repeat operations bounded. External service availability affects timing.
- Run `npm test` for reservation, capacity, state transitions, fallback, replanning, GPS, provider contracts, and HTTP guard coverage. Run `npm run typecheck`, `npm run lint`, and `npm run build` before deployment.
- Final local checks passed 19 automated tests with zero failures or skips. Node reported 89.20% line coverage for the TypeScript files loaded by these tests. A Chromium smoke test against the Docker production container completed guided dispatch, road closure, diversion approval, delivery, and reset. Independent public sessions and rejection of oversized, foreign-origin, and administrative mutations were separately verified. Axe found no violations in the tested tags across 13 desktop screens, six mobile screens, and the guided dialog. This was an automated accessibility check.

## Google Cloud Run

Deploy only after confirming the actual project, billing, and permissions with the project owner. The container uses Node.js 24 and Next.js standalone output. It binds to `0.0.0.0` on Cloud Run's injected `PORT`. `/api/health` checks the SQLite runtime. Public sessions live in one instance's memory and expire after one hour of inactivity. Cold starts, revision replacement, and process termination can erase them. Deploy with one maximum instance for this demonstration, and use instance-based CPU so after-response swarm jobs can finish.

To check the container locally:

```sh
docker build -t reliefswarm .
docker run --rm -p 127.0.0.1:8080:8080 reliefswarm
```

From the project directory, with an approved project and the Google Cloud CLI installed:

```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
gcloud run deploy reliefswarm --source . --region asia-south1 \
  --allow-unauthenticated --max-instances 1 --memory 512Mi --timeout 120 \
  --no-cpu-throttling --set-env-vars PUBLIC_DEMO=1 --port 8080
gcloud run services describe reliefswarm --region asia-south1 --format="value(status.url)"
```

For Gemini, place the value in an approved Secret Manager secret. Grant the Cloud Run runtime identity access to that secret only, then attach it at runtime. Use the actual runtime identity shown by the first command. Keep the key file outside the repo and container build context.

```bash
gcloud run services describe reliefswarm --region asia-south1 \
  --format="value(spec.template.spec.serviceAccountName)"
gcloud services enable secretmanager.googleapis.com
gcloud secrets create reliefswarm-gemini --replication-policy automatic
gcloud secrets versions add reliefswarm-gemini --data-file /secure/path/gemini-key.txt
gcloud secrets add-iam-policy-binding reliefswarm-gemini \
  --member serviceAccount:YOUR_RUNTIME_SERVICE_ACCOUNT --role roles/secretmanager.secretAccessor
gcloud run services update reliefswarm --region asia-south1 \
  --update-secrets GEMINI_API_KEY=reliefswarm-gemini:latest
```

For public verification, open the returned URL in a private browser, check `/api/health` and `/api/status`, and complete the guided demo. Open a second private browser context and confirm it receives a separate scenario. Use a configured basemap provider for sustained traffic beyond the small exercise. [Cloud Run source deployment](https://docs.cloud.google.com/run/docs/deploying-source-code) · [Container contract](https://docs.cloud.google.com/run/docs/container-contract) · [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/)

## Limitations and roadmap

The incident, resources, road restrictions, GPS, and dispatch are fictional. Weather is forecast-model data. OSRM supplies road estimates when available, with clearly labeled simulated routing as fallback. Public exercises have ephemeral state and no production operator accounts. A production rollout would require authenticated roles, durable storage, verified incident and road feeds, authorised vehicle telemetry, and field validation.

See [submission materials](SUBMISSION.md) for the developer’s LinkedIn draft, pitch, and judge questions.

Operational overlays, weather, vehicle positions, route estimates, agent outputs, and dispatch are simulated. The basemap provides geographic context for the exercise.
