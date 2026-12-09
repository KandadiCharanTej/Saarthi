# Saarthi — Complete Feature & Control Guide

**Tagline:** *Guiding relief through uncertainty.*  
**Product:** *Autonomous Emergency Response & Logistics Platform.*

This guide explains **every page, section, button, dropdown, filter, and option** inside **Saarthi** in plain English, verified directly against the implemented codebase.

---

## Live vs. Simulated Data at a Glance

- **Live:** Open-Meteo current weather & 24-hour forecasts, OSRM road geometry (when reachable), OpenStreetMap / Stadia basemap tiles, Google Gemini analysis (when `GEMINI_API_KEY` is configured), and SQLite database persistence.
- **Simulated:** Emergency incidents, relief camps, demand quantities, supplier inventory, road restrictions/closures, simulated road-network fallback, vehicle GPS tracking, and delivery dispatches.

---

## 1. Global Header & Sidebar Navigation

### Sidebar Navigation (12 Workspaces in 5 Groups)
1. **Overview → Operations Overview (`/`):** Map-first situational view, 7-stage progress bar, urgent shortages, and your single recommended next step.
2. **Emergency Response → Active Emergencies (`/emergencies`):** Create/switch emergencies and manage each incident end-to-end across 5 tabs.
3. **Emergency Response → Response Plans (`/plans`):** Review plain-English AI delivery proposals, approve stock reservations, assign vehicles, dispatch, and confirm deliveries.
4. **Logistics → Relief Requests (`/requests`):** View what each relief camp needs, how much is allocated vs. missing, add/edit requests, and request AI allocation.
5. **Logistics → Suppliers & Inventory (`/suppliers`):** Track supplier availability, total/reserved/available/low stock, and adjust warehouse stock.
6. **Logistics → Fleet & Deliveries (`/fleet`):** Monitor vehicle capacities, cargo assignments, simulated GPS playback, and live vehicle tracking map.
7. **Logistics → Routes & Map (`/routes`):** Toggle map layers, calculate OSRM or simulated corridors between any supplier and camp, and inspect road restrictions.
8. **Intelligence → AI Coordination (`/ai`):** Run the 7-specialist AI pipeline, view plain-English discoveries and handovers, and inspect technical logs.
9. **Intelligence → Crisis Simulator (`/simulator`):** Test what-if scenarios and real disruptions (road closures, breakdowns, stock drops, demand surges) and approve revised plans.
10. **Intelligence → Reports & Activity (`/reports`):** View fulfilment charts, operational alerts, and the chronological audit log.
11. **System → Help & Guide (`/help`):** Searchable FAQ, page-by-page user guide, and feature directory.
12. **System → Settings (`/settings`):** Switch active emergency, toggle compact tables/notifications, inspect integration health, and reset the demo.

### Global Top Bar Controls
- **Active Emergency Indicator:** Shows the currently selected emergency (default: `INC-2401` — *Operation SafeReach*).
- **Database Synced Indicator:** Confirms the browser is synchronized with the SQLite database via `GET /api/operations`.
- **Simulated Exercise Badge:** Reminds operators that incident overlays and dispatch are exercise records.
- **Search Operations (`Ctrl+K` / `Cmd+K`):** Opens a quick-jump search across all workspaces, emergencies, camps, areas, requests, suppliers, vehicles, routes, orders, and alerts.
- **Critical Alerts Icon / Notifications Bell Icon:** Opens `/reports?tab=alerts&severity=Critical` or the slide-over unread alerts drawer with **Mark all as read**.
- **Operator Profile (`OP`):** Opens quick links to **Help & Guide** and **Settings**.
- **Generate Plan Button:** Automatically queues an AI Coordination run (`runSwarm`) for the active emergency and opens `/ai`.
- **Start Guided Demo (Sidebar Footer):** Opens the non-blocking 12-step guided walkthrough bar across pages.

---

## 2. Operations Overview (`/`)

### What It Does
Answers four questions within 30 seconds: *What is happening? What matters right now? What should you do next? What will happen after taking that action?*

### Buttons & Controls
- **Explore Demo Emergency** *(Welcome card)*: Launches the 12-step interactive Guided Demo on Operation SafeReach.
- **Create New Emergency** *(Welcome card & Header)*: Opens the Emergency creation modal (`name`, `type`, `severity`, `status`, `population`, `location`, `regionIds`, `weather`, `risk`, `infrastructure`, `recommendation`).
- **How It Works** *(Welcome card)*: Navigates to `/help`.
- **Dismiss (`×`) / Show intro:** Hides or restores the introductory welcome card (saved in browser `localStorage`).
- **Start Guided Demo** *(Header)*: Starts the 12-step guided product tour.
- **Dynamic Primary Action Button** *(Header & Situation Panel)*: Automatically changes based on the emergency's real state:
  - *Create New Emergency* → *Add Relief Request* → *Generate Response Plan* → *Review Response Plan* → *Assign & Dispatch Vehicles* → *Monitor Active Deliveries* → *Review Revised Plan* → *View Operational Report*.
- **7-Stage Workflow Stepper:** Clickable stage cards (*1. Emergency → 2. Requirements → 3. Response Planning → 4. Review → 5. Approval → 6. Delivery → 7. Completion*) showing completed (`done`), active (`current`), and upcoming stages.
- **4 Priority Metric Cards:** Clickable summaries for *People requiring assistance*, *Critical unmet requests*, *Active deliveries*, and *Demand fulfilment %*.
- **Operational Situation Map:** Interactive Leaflet map (search, layer toggles, fit-to-operation, refresh, fullscreen, plus accessible location directory).
- **Live Weather & Quick Record Tools (Expandable):** Reveals Open-Meteo weather metrics and quick buttons for **Add relief request**, **Register supplier**, **Register vehicle**, and **Draft manual order**.

### Automatic vs. Human-Approved
- Updating metrics, map overlays, and the 7-stage indicator happens **automatically** from SQLite snapshots.
- Clicking **Generate Response Plan** automatically runs the AI pipeline, which creates **Pending approval** proposals (no stock is reserved until a human approves).

---

## 3. Active Emergencies (`/emergencies`)

### What It Does
Centralizes incident creation, switching, and end-to-end management for a selected emergency.

### Buttons, Dropdowns & Filters
- **Search box:** Filters emergency cards by name, ID, risk, or affected area name.
- **Dropdown — All emergency types:** Filters by `Flood`, `Cyclone`, `Earthquake`, `Wildfire`, `Severe storm`, or `Supply disruption`.
- **Dropdown — All severities:** Filters by `Critical`, `High`, `Medium`, or `Low`.
- **Add affected area:** Opens the region editor to add a geographic zone (`name`, `population`, `lat`, `lng`, `radius`, `severity`, `access`, `infrastructure`).
- **Create New Emergency:** Registers a new emergency incident.
- **Set active / Manage / Open workspace** *(on each Emergency card)*: Switches `preferences.operationId` to that emergency and loads it in the focused workspace below.
- **Contextual Tabs (for the selected emergency):**
  - **Situation:** Shows details, linked relief camps, **Add relief camp**, **Edit emergency details**, and **Generate AI Response Plan**.
  - **Requirements:** Lists camp requests scoped to this emergency + **Add relief request**.
  - **Response Plan:** Lists proposed and active orders scoped to this emergency + **Run AI Planning**.
  - **Deliveries:** Lists dispatched, in-transit, delayed, replanning, and delivered shipments for this emergency.
  - **Activity:** Chronological timeline of events tied to this emergency and its orders.
- **Weather Intelligence Panel (Expanded):** Live Open-Meteo current readings, operational risk badge, and 24-hour hourly forecast strip, plus **Refresh** icon button.

---

## 4. Response Plans (`/plans`)

### What It Does
Turns AI planning output into clear, actionable delivery proposals and manages the complete order lifecycle under human oversight.

### Buttons, Dropdowns & Filters
- **Generate Response Plan:** Queues a full 7-specialist AI run for the active emergency.
- **Draft manual order:** Opens the manual order creation modal (`requestId`, `supplierId`, `priority`, `etaMinutes`, `items`) creating a `Draft` order.
- **Approve All Pending (`N`):** Opens a confirmation dialog; approving reserves warehouse stock for every eligible `Pending approval` order.
- **Proposal Card Actions (for each `Pending approval` order):**
  - **Approve Plan** (or **Acknowledge & Approve** if flagged with an AI `reviewNote`): Reserves warehouse inventory (**Human approval required**).
  - **Reject:** Transitions the proposal to `Cancelled` without reserving stock.
  - **Inspect details:** Opens the order drawer.
  - **Test disruption / replan:** Opens `/simulator`.
- **Search box & Status Dropdown (`All order statuses`):** Filters the full order table by ID, camp, supplier, vehicle, or status (`Draft`, `Pending approval`, `Approved`, `Assigned`, `Dispatched`, `In transit`, `Delayed`, `Replanning required`, `Blocked`, `Delivered`, `Cancelled`).
- **Order Detail Drawer:**
  - **Assign compatible vehicle (Dropdown):** Lists uncommitted `Available`/`Delivered` vehicles whose capacity fits the order weight and vehicle-type rules (Ambulances only carry medicines/first-aid).
  - **Delivery route (Dropdown):** Lists feasible open corridors between the order's supplier and camp (or auto-selects the fastest feasible route).
  - **Lifecycle Action Buttons (context-sensitive):**
    - `Draft` → **Request approval** (`Pending approval`) or **Edit draft** or **Cancel order**.
    - `Pending approval` → **Approve order** (with confirmation if AI flagged) or **Reject proposal**.
    - `Approved` → **Assign vehicle** or **Cancel order**.
    - `Assigned` → **Dispatch order** (requires confirmation; issues reserved stock **once** and moves vehicle to `In transit`) or **Cancel order**.
    - `In transit` → **Confirm delivery** (marks order `Delivered`, updates camp fulfilment %, sets vehicle to `Delivered`) or **Report delay**.
    - `Replanning required` / `Blocked` → **Review diversion** (opens `/simulator`).

---

## 5. Relief Requests (`/requests`)

### What It Does
Shows what each relief camp needs in plain language, compares needs against allocated/delivered supplies, and identifies shortages.

### Buttons, Dropdowns & Filters
- **Add relief request:** Opens the request editor (`incidentId`, `campId`, `priority`, optional `deadline`, and supply items/quantities).
- **Search box:** Filters by request ID, camp name, area, or supply name.
- **All priorities (Dropdown):** Filters by `Critical`, `High`, `Medium`, `Low`.
- **All statuses (Dropdown):** Filters by `Open`, `In progress`, `Fulfilled`.
- **Details (Drawer):**
  - Displays plain-language requirement sentence, urgency score (`0–100`) with expandable technical breakdown, per-supply breakdown (*Required, Allocated, Delivered, Still needed, Available, Supply gap*), and top 3 ranked suppliers.
  - **Edit request:** Modifies items/priority (validation blocks lowering quantities below already reserved + delivered totals).
  - **Request AI Allocation:** Runs deterministic coordination (`runCoordination`) scoped to this request and opens `/plans`.
  - **Draft manual order:** Opens the order editor pre-filled with this request.

---

## 6. Suppliers & Inventory (`/suppliers`)

### What It Does
Manages supplier warehouses, distinguishes total vs. reserved vs. available stock, and explains why AI prefers specific suppliers.

### Buttons, Tabs & Filters
- **Register supplier:** Adds a new warehouse (`name`, `area`, `lat`, `lng`, `reliability`, `contact`, `access`, `available`).
- **Tab Bar (`Suppliers` / `Inventory`):** Switches between warehouse directory and individual supply stock lines.
- **Search box & Availability Dropdown (`Available` / `Unavailable`):** Filters suppliers or stock rows.
- **Stock States Dropdown (Inventory tab):** Filters by `Available`, `Low stock` (below threshold), or `Unavailable`.
- **View stock / Open Drawer:** Shows supplier coordinates, distance to incident hub, why AI selects this supplier, and stock table.
- **Edit supplier:** Updates availability or access (`Open`, `Restricted`, `Closed`). *(Note: disabling a supplier automatically places unissued reserved orders into `Replanning required`.)*
- **Adjust stock:** Opens the inventory adjustment modal to update total stock and low-stock threshold (cannot reduce below currently reserved stock).

---

## 7. Fleet & Deliveries (`/fleet`)

### What It Does
Tracks vehicle availability, cargo orders, destinations, and simulated GPS movement.

### Buttons, Dropdowns & Filters
- **Register vehicle:** Adds a vehicle (`id`, `type`, `capacity` kg, `driver`, `area`, `status`, `lat`, `lng`).
- **Simulated GPS Delivery Tracking Panel:**
  - **Start / Pause / Resume tracking:** Starts or pauses the shared simulation clock (`tracking.startedAt`).
  - **Reset GPS clock:** Resets elapsed simulation time and in-transit progress to `0%`.
  - **Playback speed (Dropdown):** Sets simulation speed (`1×`, `10×`, `30×`, `60×`, `120×`).
- **Live Delivery Tracking Map & Selected Vehicle Panel:** Click any vehicle marker or row to view its linked order, destination camp, cargo, route, ETA, and **Manage order** / **Edit vehicle**.
- **Search box, Vehicle Type Dropdown, Status Dropdown:** Filter the vehicle register.
- **Edit vehicle or status:** Update capacity, driver, or mark `Breakdown` / `Unavailable` *(automatically queues active orders for reassignment)*.

---

## 8. Routes & Map (`/routes`)

### What It Does
Provides an interactive GIS workspace to inspect map layers, calculate road routes, and review closures.

### Buttons, Dropdowns & Map Tools
- **Starting location (Dropdown) & Destination (Dropdown):** Choose any supplier and relief camp to filter corridors and see straight-line distance.
- **Calculate road routes:** Calls `POST /api/operations` (`planRoutes`) to query OSRM road geometry (avoiding active closures, falling back to Dijkstra on the simulated Hyderabad graph if OSRM is unreachable or blocked).
- **Map Toolbar (Top-right of map):**
  - **Search map locations:** Find and pan to any camp, supplier, vehicle, or route.
  - **Toggle map layers:** Show/hide *Affected areas, Relief camps, Suppliers, Vehicles, Delivery routes, Road restrictions, Emergency centres, Hospitals, Camp service area*, plus layer filter dropdown.
  - **Fit map to active emergency:** Re-centers and zooms to the active incident's affected areas.
  - **Refresh map data:** Syncs the latest scenario snapshot.
  - **Follow selected vehicle:** Locks map panning to a selected moving vehicle.
  - **Expand map fullscreen:** Toggles fullscreen mode.
- **Accessible location & route directory:** Keyboard-accessible list beneath every map to select and focus any entity without needing mouse drag.

---

## 9. AI Coordination (`/ai`)

### What It Does
Runs the 7-specialist AI pipeline and presents every agent's inputs, discoveries, and recommendations in plain English (with expandable technical logs).

### Buttons & Dropdowns
- **Run AI Coordination / Stop current run:** Starts `executeSwarm` (or cancels an active run). Automatically creates `Pending approval` orders in `/plans` (or a diversion comparison in `/simulator` if orders need replanning).
- **Reset Demo:** Opens confirmation dialog to restore the initial SafeReach dataset.
- **Emergency Selector (Dropdown) & Run History Selector (Dropdown):** Inspect runs for any emergency or past workflow execution.
- **Quick deterministic allocation:** Runs `runCoordination` immediately without sequential AI calls.
- **Specialist Cards (Click any of the 8 cards):** Opens a drawer showing *What it received*, *What it discovered*, *Confidence / uncertainty*, and expandable *Technical details & tool calls* (official agent name, duration, tools executed, evidence IDs).
- **Technical Details (Collapsible):** Shows official agent names, structured `AgentMessage` handovers, and recent audit events.

---

## 10. Crisis Simulator (`/simulator`)

### What It Does
Lets operators and judges test disruptions, preview hypothetical impacts safely, and approve AI-generated route diversions.

### Scenario Action Buttons
1. **A road becomes blocked (`road-block`):** Closes a selected open corridor. *Automatic:* freezes GPS, marks affected orders `Replanning required`, and queues `route` + `logistics` AI replanning.
2. **A delivery vehicle breaks down (`vehicle-breakdown`):** Takes a vehicle out of service. *Automatic:* holds active orders for reassignment and queues `fleet` + `route` + `logistics`.
3. **A supplier runs low on stock (`supplier-shortage`):** Halves unreserved stock while protecting existing reservations.
4. **A supplier becomes unavailable (`supplier-unavailable`):** Disables a warehouse and queues unissued reserved orders for supplier reassignment.
5. **Emergency demand increases (`demand-surge`):** Raises a request's quantities by 25% and marks it `Critical`.
6. **A new relief camp requires help (`critical-request`):** Adds an urgent request for 2,400 L water + 120 shelter kits.
7. **A delivery is delayed (`delivery-delay`):** Adds simulated delay minutes and pauses GPS for that order.
8. **Advance a delivery on its route (`delivery-progress`):** Moves an in-transit shipment forward by 25% along its corridor.
9. **Escalate flood severity (`start-flood`):** Increases incident population and demand by 15% and triggers full AI reassessment.
10. **Recalculate affected deliveries (`replan`):** Computes an alternate route/vehicle/supplier comparison for blocked orders.
11. **Approve revised plan (`approve-plan`):** *(Human approval required)* Resumes blocked shipments on the revised route/vehicle.
12. **Reject revised plan (`reject-plan`):** *(Human decision)* Keeps affected shipments in review.

### Additional Controls
- **Target Dropdown & Delay Input:** Selects the specific route, vehicle, supplier, camp, or order for the chosen scenario.
- **Preview impact (without saving):** Calls `POST /api/intelligence` (`action: "preview"`) on a cloned snapshot to display before/after metrics and Gemini tradeoff explanation without changing the database.
- **Before & After Plan Comparison:** Shows original vs. revised travel time, km, fulfilment %, fleet %, impacted orders, and **Approve Revised Plan** / **Reject Plan** buttons.

---

## 11. Reports & Activity (`/reports`), Help & Guide (`/help`), Settings (`/settings`)

- **Reports & Activity (`/reports`):**
  - **Tab Bar (`Reports` / `Alerts` / `Activity Log`):**
    - *Reports:* Supply vs. demand bar chart, order status donut chart, resource fulfilment progress bars, fleet readiness, delivery variance table, supplier contributions, and replanning comparison.
    - *Alerts:* Searchable/filterable alert register (`severity`, `category`, `Unread`/`Read`) with **Mark read** and **Mark all as read**.
    - *Activity Log:* Chronological operational audit timeline.
- **Help & Guide (`/help`):** Searchable FAQ (including the Saarthi brand story), page guide, feature directory, and live vs. simulated breakdown.
- **Settings (`/settings`):**
  - **Active emergency operation (Dropdown):** Switches the default incident context.
  - **Compact tables (Toggle):** Reduces table row padding.
  - **Top bar notifications (Toggle):** Shows/hides unread alert badges in the header.
  - **Reset Demo:** Confirmation dialog restoring the initial SafeReach database.
  - **Live Integrations & Simulation Status:** Live status read from `/api/status` and `/api/intelligence`.
