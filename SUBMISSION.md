# ReliefSwarm AI submission materials

## Release status

The local production build and Docker exercise passed. The public GitHub repository currently reports 115 KiB and one remote branch, `main`. The final Stage 5 changes are local. Publish the reviewed source to that branch, then deploy and verify the unauthenticated Cloud Run URL using the [deployment instructions](README.md#google-cloud-run).

## LinkedIn draft for Kandadi Charan Tej

I’m participating in **PromptWars × NIAT-Aurora** with **ReliefSwarm AI** for the *Autonomous Emergency Response & Supply Chain Logistics Swarm* challenge.

ReliefSwarm helps an emergency operator work through a disruption from demand assessment to delivery. Seven specialised agents exchange structured findings. Google Gemini supports contextual analysis, and deterministic checks enforce available stock, vehicle payload, and route constraints before an operator approves an order.

In the fictional Hyderabad flood exercise, a simulated road closure interrupts a dispatched vehicle. The relevant agents reassess the delivery, the app calculates a diversion, and the operator reviews the revised route before continuing. Open-Meteo provides forecast data, and OSRM supplies road geometry when available. The disaster, inventory, GPS, and dispatch are simulated.

GitHub: https://github.com/KandadiCharanTej/ReliefSwarm-AI.git

#PromptWars #NIATAurora #Gemini #MultiAgentAI #EmergencyLogistics #SupplyChain

Add the verified Cloud Run link before publishing if deployment has been completed. This draft is for manual publication.

## Two-minute pitch

When infrastructure goes down, emergency logistics teams have to update decisions faster than their spreadsheets, calls, and route plans can keep up. A warehouse can run out of stock, a vehicle can break down, and a route can close while supplies are already on the road.

ReliefSwarm AI gives the operator a shared command centre. It ranks the most urgent needs, checks supplier stock, selects vehicles with enough payload, and generates a plan against the known road restrictions. Seven specialists pass structured evidence from weather intelligence through logistics. Gemini helps interpret tradeoffs and explains the recommendations. The system checks quantities, vehicle capacity, and route feasibility with deterministic services.

In our Hyderabad exercise, a coordinator approves a relief order and dispatches a simulated vehicle. The map shows it moving. When we block its corridor, the route and logistics specialists reassess the delivery. The operator sees the original and revised estimates, approves a diversion, and confirms receipt. Stock is issued once, and fulfilment changes when receipt is recorded.

Open-Meteo provides actual forecast data and OSRM can supply actual road geometry. The incident, stock, vehicles and dispatch are exercise records. The app can run the demo with deterministic logic when a provider is unavailable. The Cloud Run container is prepared for the hosted exercise. A production system would need authenticated operational roles, durable shared storage, verified feeds, and authorised vehicle tracking.

## Judge questions

- **What is different from a conventional logistics dashboard?** The app links changing conditions to scoped replanning, operator approval, and a recorded state transition.
- **Why multiple agents?** Weather, disaster assessment, demand, suppliers, fleet, routing, and logistics each require a different data scope. A road closure can rerun just route and logistics review.
- **How do they collaborate?** The orchestrator persists structured handovers with the workflow snapshot, evidence, and execution source.
- **How do you handle unsupported AI claims?** The server validates structured outputs and record IDs. Deterministic tools supply quantities, availability, capacity and geometry. AI review flags require operator acknowledgment.
- **How are resources assigned?** A priority-weighted greedy plan splits fulfilment across available suppliers and compatible vehicles. Reservations occur on approval and deduction occurs on dispatch.
- **What happens when a road blocks?** Geometry checks mark affected orders, the route specialist evaluates alternatives, and the revised plan waits for approval.
- **What happens when Gemini fails?** Bounded timeouts and limited retries fall back to the same deterministic planning services. The execution records show which output used each source.
- **Which sources are live?** Gemini when configured, Open-Meteo forecast models, and OSRM road geometry when available. Incident overlays, stock, GPS, and dispatch are fictional.
- **How does Cloud Run fit?** One container serves the UI, API and local SQLite exercise. The prepared public mode isolates browser sessions within an ephemeral instance.
- **How is the app secured?** Server-only provider credentials, validated inputs, browser origin checks, public demo limits, transactional state changes, and human approval.
- **How was the app tested?** Automated logistics, workflow, provider and HTTP tests plus browser and container smoke checks are documented in the final verification report.
- **What is the path to production?** Add durable multi-instance storage, authenticated operational roles, verified closures, authorised telemetry, monitoring, and field validation.

## Seven-parameter self-audit

1. **Code quality.** The API, agent, planning, and storage modules retain distinct responsibilities. The final change centralizes HTTP validation and Cloud Run session setup in [HTTP safeguards](src/server/http.ts). ESLint, TypeScript, and the production build passed. Browser workflow automation remains a local smoke harness.
2. **Security.** Public sessions have isolated SQLite state, origin checks, bounded parsing, rate budgets, and restricted planning administration. [HTTP tests](tests/http.test.ts) exercise invalid input and rate limits. The production dependency audit reported zero advisories. Signature-based scans found no matching credentials in local Git history or browser assets. Production access would require authenticated roles and abuse monitoring.
3. **Efficiency.** Conditional snapshots, bounded sessions, cached providers, targeted specialist execution, and a shared GPS clock limit repeat work. A Docker smoke request returned a 32,842-byte initial exercise snapshot in 364 ms on this workstation. A subsequent unchanged request returned HTTP 304. This is a local sample. Public Cloud Run performance remains to be measured.
4. **Testing.** The suite passed 19 tests with zero failures or skips. The production browser exercise covered the guided run through delivery and reset. The tests primarily use fictional records and mock provider failures, alongside actual provider smoke checks.
5. **Accessibility.** The final pass aligned accessible names with visible controls, labeled action columns, made the forecast keyboard-scrollable, added a map list and textual chart values, and reduced motion where requested. Axe reported no violations in the tested desktop, mobile, and guided-dialog states. Manual assistive-technology testing remains.
6. **Alignment.** The [traceability table](README.md#problem-statement-traceability) maps weather, GPS, stock, routing, order coordination, and collaboration to implementation and tests. The browser demonstration verified automatic road-closure reassessment. Incidents, GPS, and dispatch remain simulated.
7. **Google services.** The official Gemini SDK returned a valid structured response in the live final smoke check. The [Dockerfile](Dockerfile) and [deployment instructions](README.md#google-cloud-run) prepare Cloud Run and optional Secret Manager configuration. Public Cloud Run verification requires an approved Google Cloud project and authenticated deployer.
