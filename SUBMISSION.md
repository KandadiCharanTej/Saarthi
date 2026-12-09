# Saarthi — Submission Materials

**Tagline:** *Guiding relief through uncertainty.*  
**Product:** *Autonomous Emergency Response & Logistics Platform.*

## Brand Story

**Saarthi** is inspired by Krishna's role as Arjuna's charioteer (*Saarthi*) in the Mahabharata—symbolising calm guidance, strategic clarity, coordination, and navigating uncertainty when conditions change rapidly. Just as a Saarthi steers through complex terrain without taking agency away from the decision-maker, our platform coordinates relief demands, warehouses, vehicles, routes, and seven collaborative AI specialists while keeping final approval firmly with the human responder.

---

## LinkedIn Draft for Kandadi Charan Tej

I’m excited to share **Saarthi** — *Guiding relief through uncertainty* — built for **PromptWars × NIAT-Aurora** under the *Autonomous Emergency Response & Supply Chain Logistics Swarm* challenge.

Inspired by the role of a *Saarthi* (charioteer) who guides through complexity and uncertainty, Saarthi is an Autonomous Emergency Response & Logistics Platform that helps disaster responders coordinate essential supplies from emergency assessment to confirmed delivery.

Inside Saarthi:
- Seven specialised AI agents (*Weather Analyst, Emergency Analyst, Demand Planner, Supply Finder, Fleet Coordinator, Route Planner, and Relief Coordinator*) pass structured findings and validate plans before human approval.
- Google Gemini supports contextual analysis and tradeoff explanations, while deterministic services strictly enforce warehouse stock, vehicle payload compatibility, and road restrictions.
- In our simulated Hyderabad flood exercise (**Operation SafeReach**), blocking an active delivery road automatically freezes simulated GPS, triggers targeted AI replanning, and presents a side-by-side route comparison for operator approval.
- Live Open-Meteo weather forecasts and OSRM road geometry integrate alongside simulated emergency overlays and SQLite persistence, packaged for Google Cloud Run.

GitHub: https://github.com/KandadiCharanTej/ReliefSwarm-AI.git

#Saarthi #PromptWars #NIATAurora #Gemini #MultiAgentAI #EmergencyLogistics #SupplyChain #CloudRun

*(Add the verified Cloud Run URL before publishing if deployment has been completed.)*

---

## Two-Minute Pitch

When disasters strike, emergency logistics teams must adjust decisions faster than spreadsheets, phone calls, and static route maps allow. A warehouse runs out of stock, a truck breaks down, or floodwater closes a road while supplies are already en route.

**Saarthi** — *Guiding relief through uncertainty* — gives emergency coordinators a unified, map-first operational workspace. Inspired by the charioteer who guides through uncertainty, Saarthi connects an incident through seven clear stages: from emergency registration and camp requirements to AI planning, human approval, live simulated dispatch, and autonomous replanning.

Seven specialised AI agents pass structured evidence from weather analysis through route and logistics coordination. Google Gemini interprets tradeoffs and flags items needing extra attention, while deterministic services enforce stock reservations, vehicle payload limits, and road closures. Crucially, the AI never dispatches autonomously—an operator reviews plain-English delivery proposals and approves stock reservations and route diversions.

In our Hyderabad flood exercise, when we block a road carrying an active shipment, Saarthi freezes simulated GPS, reruns the Route Planner and Relief Coordinator, and presents a clear before-and-after route comparison so the operator can approve the diversion and complete delivery.

---

## Three-Minute Judge Demonstration Script

See the complete timed walkthrough in [WORKFLOW_GUIDE.md](WORKFLOW_GUIDE.md#6-three-minute-judge-demonstration-guide).

---

## Likely Judge Questions & Clear Answers

1. **Why the name Saarthi?**  
   *Saarthi* means charioteer in Sanskrit, inspired by Krishna guiding Arjuna in the Mahabharata. It captures our design philosophy: guiding human emergency operators through rapidly changing, uncertain disaster logistics rather than replacing human judgment.
2. **What makes Saarthi different from a conventional logistics dashboard?**  
   Every incident flows through a connected 7-stage operational workflow where changing conditions (blocked roads, breakdowns, stock drops, weather changes) automatically trigger targeted AI replanning and side-by-side comparisons gated by human approval.
3. **Why use seven specialised AI agents instead of one large prompt?**  
   Each specialist owns a distinct operational scope (*Weather, Assessment, Demand, Supply, Fleet, Route, Coordination*). When a road closes, only *Route Planner* and *Relief Coordinator* need to rerun—making replanning faster, cheaper, and easier to audit.
4. **How do you prevent AI hallucinations from corrupting inventory or vehicle assignments?**  
   Gemini only receives bounded tool facts and must return schema-validated JSON citing existing IDs. Deterministic services calculate quantities, capacities, and route geometry, and a final Plan Validator rechecks constraints against the latest SQLite revision before queuing proposals for human approval.
5. **What happens if Gemini is unavailable or rate-limited?**  
   Bounded timeouts and retries fall back seamlessly to the deterministic planning engine. The UI explicitly labels whether each specialist output came from Gemini or deterministic execution.
6. **Which data is live and which is simulated?**  
   Live: Open-Meteo weather forecasts, OSRM road geometry (when reachable), OpenStreetMap/Stadia basemap tiles, Google Gemini analysis (when `GEMINI_API_KEY` is configured), and SQLite persistence. Simulated: incidents, camp populations, warehouse stock, road closures, vehicle GPS positions, and dispatch confirmations.
7. **How does Google Cloud Run fit?**  
   A single Node.js 24 Next.js standalone container serves the UI, API routes, and SQLite database (`/api/health` readiness check), with `PUBLIC_DEMO=1` isolating browser sessions and `GEMINI_API_KEY` injected via Secret Manager.

---

## Seven-Parameter Self-Audit

1. **Code quality:** Modular separation across UI workspaces, pure planning/routing/tracking libraries, and transactional SQLite services. TypeScript (`tsc --noEmit`), ESLint, and production build pass cleanly.
2. **Security:** Server-only API credentials, Zod input validation, bounded JSON parsing, browser origin checks, `If-Match` concurrency checks, idempotency receipts, and human approval before stock reservation or dispatch.
3. **Efficiency:** Conditional `ETag`/`304` polling, in-memory provider caches, targeted specialist replanning, and client-side GPS interpolation from a shared scenario clock.
4. **Testing:** 19 automated unit/integration tests covering order atomicity, stock reservation, single-issue dispatch, demand scoring, greedy allocation, fleet guards, Dijkstra routing, Gemini schema/fallback, and HTTP security pass with zero failures or skips, alongside full production build and API E2E workflow verification.
5. **Accessibility:** High-contrast light theme (`#F7F8FA` / `#FFFFFF` / `#172033`), semantic landmarks, Radix accessible dialogs, keyboard shortcuts, reduced-motion support, and an accessible location/route directory beneath every map.
6. **Alignment:** Directly addresses *Autonomous Emergency Response & Supply Chain Logistics Swarm* with weather, GPS, supply, routing, multi-agent collaboration, and autonomous disruption replanning.
7. **Google services:** Official `@google/genai` SDK (`gemini-3.1-flash-lite` default) for contextual multi-agent review and what-if tradeoff explanations, plus Google Cloud Run (`Dockerfile`) and Secret Manager deployment instructions.
