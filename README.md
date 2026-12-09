# ReliefSwarm AI

Intelligent Coordination. Faster Relief.

ReliefSwarm AI is an emergency operations and relief logistics workspace. The demonstration uses the fictional Hyderabad flood exercise **Operation SafeReach**.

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

The app automatically migrates and seeds a local SQLite database. `npm run db:seed` initialises or checks it explicitly. Set `RELIEFSWARM_DB_PATH` to choose another file. Runtime databases are ignored by Git. All clients connected to the same server share the scenario. Display preferences stay in each browser. Settings restores the shared seed after confirmation.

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

The local server processes queued runs after responding to API requests. A server interruption can leave an unfinished run, which an operator can cancel and restart. This prototype uses simulated weather, routes and dispatch and is intended for demonstration.

Use `GET` and `PATCH /api/operations/planning-config` to read or update planning rates and priority weights. Use `POST /api/operations/inventory/<supplier>/adjust` with a resource and a signed delta for atomic stock adjustments.

This local exercise uses a shared operator workspace without authentication. Operational records from Stage 1 browser storage remain separate from the seeded SQLite database.

Operational overlays, weather, vehicle positions, route estimates, agent outputs, and dispatch are simulated. The basemap provides geographic context for the exercise.
