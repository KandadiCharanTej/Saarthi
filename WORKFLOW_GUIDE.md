# Saarthi — Complete Workflow & Judge Demo Guide

**Tagline:** *Guiding relief through uncertainty.*  
**Product:** *Autonomous Emergency Response & Logistics Platform.*

This guide walks through the complete end-to-end **Saarthi** emergency response workflow using the built-in Hyderabad flood demonstration (**Operation SafeReach**, `INC-2401`). Every step tells you **which page to open, which button to click, and what result to expect**.

---

## 1. End-to-End 16-Step Beginner Walkthrough

### Step 1 — Create or Select an Emergency
- **Open:** **Active Emergencies** (`/emergencies`) or **Operations Overview** (`/`).
- **Click:** **Create New Emergency** (or review the pre-loaded *Hyderabad Flood Response · Operation SafeReach* card).
- **What happens:** Submitting the form saves the emergency (`INC-*`), links it to affected areas, logs an operational event, and updates the 7-stage workflow stepper to Stage 1 (*Emergency*).

### Step 2 — Collect Live Weather Information
- **Open:** **Active Emergencies** (`/emergencies`) or expand *Live Weather & Quick Record Tools* on **Operations Overview** (`/`).
- **Click:** The **Refresh** icon on the *Weather Intelligence* panel (it also loads automatically).
- **What happens:** The server queries **Open-Meteo** for live temperature, precipitation, rain rate, wind, and a 24-hour forecast at the emergency coordinates. If rainfall/wind crosses risk thresholds, an alert is raised and a targeted AI review is queued automatically.

### Step 3 — Identify Affected Regions & Relief Requirements
- **Open:** **Relief Requests** (`/requests`) (or the **Requirements** tab inside **Active Emergencies**).
- **Click:** **Add relief request** (or click any existing request like `REQ-001` to inspect it).
- **What happens:** You choose the emergency, relief camp, priority (`Critical`/`High`/`Medium`/`Low`), and needed supply quantities (e.g., `200 L` drinking water). The system scores urgency (`0–100`) and displays plain-English gaps (*needed, allocated, still required*).

### Step 4 — Run the Seven Collaborative AI Agents
- **Open:** **AI Coordination** (`/ai`) — or simply click **Generate Plan** in the top bar from any page.
- **Click:** **Run AI Coordination**.
- **What happens:** Seven specialists execute sequentially, each passing structured findings (`AgentMessage`) to the next:
  1. **Weather Analyst** (`weather`) → Checks live/recorded weather and risk level.
  2. **Emergency Analyst** (`assessment`) → Evaluates affected areas, camps, and population exposure.
  3. **Demand Planner** (`demand`) → Ranks open relief requests by urgency, deadlines, and shortages.
  4. **Supply Finder** (`supplier`) → Identifies warehouses with unreserved stock.
  5. **Fleet Coordinator** (`fleet`) → Matches available vehicles with sufficient payload capacity.
  6. **Route Planner** (`route`) → Evaluates feasible corridors avoiding active closures.
  7. **Relief Coordinator** (`logistics`) → Consolidates proposals into a draft response plan.
  8. **Plan Validator** (`orchestrator`) → Revalidates constraints against the latest SQLite snapshot and creates `Pending approval` relief orders.

### Step 5 — How Suppliers & Available Supplies Are Identified
- **Open:** **Suppliers & Inventory** (`/suppliers`).
- **Inspect:** Switch between **Suppliers** and **Inventory** tabs.
- **What happens:** Saarthi calculates **Available Stock = Total Stock − Reserved Stock** (only for warehouses marked `Available` and not `Closed`). Suppliers are ranked by available stock, proximity to the camp, and historical reliability.

### Step 6 — How Vehicles Are Selected
- **Open:** **Fleet & Deliveries** (`/fleet`) or inspect a proposed order in **Response Plans** (`/plans`).
- **What happens:** Saarthi filters for vehicles that are `Available` or `Delivered`, not committed to another active order, have `capacity >= payload weight (kg)`, and obey compatibility rules (e.g., *Ambulances* only carry medicines and first-aid kits).

### Step 7 — How Delivery Routes Are Calculated
- **Open:** **Routes & Map** (`/routes`).
- **Select & Click:** Choose a *Starting location (Supplier)* and *Destination (Relief Camp)* and click **Calculate road routes**.
- **What happens:** Saarthi queries **OSRM** for real road geometry and checks it against active simulated road closures. If OSRM is unavailable or blocked, Saarthi uses Dijkstra shortest-path search on its simulated Hyderabad road graph.

### Step 8 — Review the AI-Generated Response Plan
- **Open:** **Response Plans** (`/plans`).
- **Inspect:** Read the plain-English proposal cards at the top (e.g., *"Deliver 1,300 L of drinking water from Secunderabad Food Bank to Uppal Community Centre using RS-001 (32 min simulated route)."*).
- **What happens:** No stock is locked yet—proposals wait safely in `Pending approval` until a human operator reviews them.

### Step 9 — Approve the Response Plan (Human-in-the-Loop)
- **Open:** **Response Plans** (`/plans`).
- **Click:** **Approve Plan** on a proposal card (or **Approve All Pending**). If the AI flagged a `reviewNote`, click **Acknowledge & Approve**.
- **What happens:** The order transitions to `Approved` and atomically reserves the requested supplies at the supplier warehouse so no other order can double-book them.

### Step 10 — Assign Vehicle, Dispatch & Start Simulated GPS Tracking
- **Open:** **Response Plans** (`/plans`) → click **Dispatch** (or **Open**) on an `Approved` order.
- **Click:** Choose a vehicle → **Assign vehicle** → **Dispatch order** → **Confirm simulated dispatch**.
- **Then open:** **Fleet & Deliveries** (`/fleet`) and click **Start tracking** (adjust speed to `60×` if desired).
- **What happens:** Dispatch deducts reserved warehouse stock **once** (`stockIssued: true`), moves the order to `Dispatched`/`In transit`, and animates the vehicle marker along its assigned route on the map.

### Step 11 — Simulate a Road Blockage
- **Open:** **Crisis Simulator** (`/simulator`).
- **Click:** Select **A road becomes blocked** → pick the active route carrying your dispatched vehicle → click **A road becomes blocked**.
- **What happens:** Saarthi freezes simulated GPS coordinates, adds an active `RoadRestriction`, turns the route `Blocked` (red on the map), switches affected shipments to `Replanning required`, and creates critical alerts.

### Step 12 — Watch AI Automatically Propose an Alternative Plan
- **Where:** Automatically triggered after Step 11 (inspect progress in **AI Coordination** `/ai` or stay in **Crisis Simulator** `/simulator`).
- **What happens:** The server automatically queues a targeted run of **Route Planner** (`route`) and **Relief Coordinator** (`logistics`), searches for a feasible diversion from the vehicle's current position, and builds a **Before & After Plan Comparison** (`original` vs. `revised` minutes, distance, and resource commitments).

### Step 13 — Handling Vehicle Breakdowns & Supplier Shortages
- **Open:** **Crisis Simulator** (`/simulator`).
- **Try:**
  - **A delivery vehicle breaks down:** Holds active orders for reassignment and runs `fleet + route + logistics` to suggest a replacement vehicle.
  - **A supplier runs low on stock / becomes unavailable:** Preserves already-issued cargo in transit while putting unissued reserved orders into `Replanning required` so `supplier + fleet + route + logistics` can locate an alternate warehouse.

### Step 14 — Approve the Revised Plan
- **Open:** **Crisis Simulator** (`/simulator`) (or **Routes & Map** `/routes`).
- **Click:** **Approve Revised Plan** beneath the *Before & After Plan Comparison*.
- **What happens:** Saarthi revalidates the alternate route, vehicle, and stock, updates the order's route/ETA, and resumes delivery (`In transit` or `Assigned`).

### Step 15 — Complete the Delivery
- **Open:** **Response Plans** (`/plans`).
- **Click:** **Update** on the `In transit` order → **Confirm delivery**.
- **What happens:** The order becomes `Delivered` (`100%`), and the vehicle moves to `Delivered` at the relief camp's coordinates, making it available for future dispatches.

### Step 16 — Review Updated Inventory, Demand & Reports
- **Open:** **Reports & Activity** (`/reports`), **Relief Requests** (`/requests`), and **Suppliers & Inventory** (`/suppliers`).
- **What happens:** Camp fulfilment percentages increase, delivered quantities update in the *Supply vs. outstanding demand* chart, delivery variance is recorded, and every action appears in the *Activity Log*.

---

## 2. Workflow & Architecture Diagrams

### End-to-End Multi-Agent Collaboration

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
    O -->|"Pending approval"| H["Human Operator Approval"]
```

### Data Flow & Guardrails

```mermaid
flowchart TD
    UI["Saarthi Light-Theme UI"] <-->|"ETag / If-Match / Idempotency-Key"| API["Validated Next.js API"]
    API <--> DB["SQLite Repository & Audit Log"]
    API --> DET["Deterministic Planning, Fleet & Routing"]
    API --> OWM["Open-Meteo Weather (Live)"]
    API --> OSRM["OSRM Road Geometry (Live + Fallback)"]
    API --> GEM["Google Gemini SDK (Optional Review)"]
    DET --> VAL["Constraint Revalidation"]
    GEM --> VAL
    VAL -->|"Requires Operator Approval"| UI
```

### Autonomous Disruption Replanning

```mermaid
sequenceDiagram
    participant Op as Operator
    participant Sim as Crisis Simulator
    participant API as Backend & SQLite
    participant AI as Route Planner + Relief Coordinator

    Op->>Sim: Click "A road becomes blocked"
    Sim->>API: Freeze GPS & mark corridor Blocked
    API->>API: Set active orders to "Replanning required"
    API-->>AI: Auto-queue targeted specialists (route -> logistics)
    AI->>API: Compute diversion + Before/After comparison
    Op->>Sim: Review comparison & click "Approve Revised Plan"
    Sim->>API: Revalidate & resume shipment on alternate route
```

---

## 3. Real vs. Simulated Functionality

| Capability | Status | Details |
| --- | --- | --- |
| **Google Gemini Intelligence** | **Live (when key configured)** | `@google/genai` (`gemini-3.1-flash-lite` default) reviews tool outputs, explains tradeoffs, and flags proposals for review. Falls back cleanly to deterministic logic if unconfigured or timed out. |
| **Weather Forecasts** | **Live API + Cache** | Queries Open-Meteo over HTTPS with 5-minute in-memory caching and automatic risk escalation triggers. |
| **Road Routing** | **Live API + Fallback** | Queries OSRM (`routing.openstreetmap.de`) for real Hyderabad road geometry, validates against simulated closures, and falls back to Dijkstra on a simulated road graph. |
| **Database & Concurrency** | **Live (SQLite)** | Real transactional persistence, revision checks (`If-Match`), idempotency keys, and single-issue stock deduction. |
| **Emergency & Supply Data** | **Simulated Exercise** | Operation SafeReach incidents, affected regions, relief camps, demand numbers, and warehouse stock are fictional exercise data. |
| **GPS Tracking & Closures** | **Simulated Exercise** | Vehicle GPS coordinates interpolate smoothly along routes from the shared scenario clock; road closures and breakdowns are simulated events. |

---

## 4. Three-Minute Judge Demonstration Guide

### Opening Pitch (0:00–0:25)
> *"During disasters, plans break every hour—roads flood, warehouses run short, and trucks break down. We built **Saarthi**—inspired by the charioteer who guides through uncertainty. Saarthi is an Autonomous Emergency Response & Logistics Platform that coordinates seven specialised AI agents, live weather and road geometry, and deterministic logistics checks—while keeping human operators firmly in control."*

### Live Walkthrough (0:25–2:40)
1. **Operations Overview (`/`):**
   - Point out the clean light-theme layout, the **7-Stage Workflow Stepper**, the **Operational Situation Map**, and the **Current Situation & Next Action** panel.
   - Click **Generate Plan** in the top bar (or open **AI Coordination** `/ai` and click **Run AI Coordination**).
2. **AI Coordination (`/ai`):**
   - Show the 7 specialists running sequentially (*Weather Analyst → Relief Coordinator*). Click one specialist card to show *What it received*, *What it discovered*, and *Confidence/uncertainty*. Note whether **Gemini AI** or **Deterministic fallback** executed.
3. **Response Plans (`/plans`) & Fleet (`/fleet`):**
   - Open **Response Plans** (`/plans`), read a plain-English proposal card, click **Approve Plan** (explain: reserves stock), then click **Open / Dispatch** → assign a vehicle → **Confirm simulated dispatch** (explain: issues stock once).
   - Open **Fleet & Deliveries** (`/fleet`) and click **Start tracking** (`60×`) to show the simulated vehicle moving on the map.
4. **Crisis Simulator (`/simulator`):**
   - Open **Crisis Simulator** (`/simulator`), select **A road becomes blocked**, choose the active corridor, and click **A road becomes blocked**.
   - Show the system automatically freezing GPS, flagging the order `Replanning required`, running **Route Planner + Relief Coordinator**, and displaying the **Before & After Plan Comparison**.
   - Click **Approve Revised Plan** to resume delivery on the diversion route.
5. **Completion (`/plans`):**
   - Return to **Response Plans** (`/plans`) and click **Confirm delivery** on the order to mark it `Delivered` and update fulfilment %.

### Google Services Summary (2:40–2:50)
- **Google Gemini (`@google/genai`):** Structured contextual analysis and what-if tradeoff explanations across specialists.
- **Google Cloud Run + Secret Manager:** Containerized single-service deployment with `PUBLIC_DEMO=1` browser isolation and runtime secret injection.

### Closing Pitch (2:50–3:00)
> *"Saarthi proves that multi-agent AI and deterministic operations can work together safely: AI reasons through uncertainty and proposes fast diversions, deterministic rules protect every unit of stock and payload, and human responders always make the final call. Thank you."*
