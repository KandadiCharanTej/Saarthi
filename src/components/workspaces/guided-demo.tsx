"use client";

import { ArrowLeft, ArrowRight, Play, RotateCcw, SkipForward, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge, Button, IconButton, Progress } from "@/components/ui/primitives";
import { operationId } from "@/data/scenario";
import { useInterface } from "@/store/interface";
import { useOperations } from "@/store/operations";
import type { OrderStatus } from "@/types/operations";

interface TourStepDef {
  title: string;
  purpose: string;
  path: string;
  target?: string;
}

const steps: TourStepDef[] = [
  {
    title: "1. Understand the simulated emergency",
    purpose: "Saarthi guides you through Operation SafeReach, a fictional Hyderabad flood scenario. Review the map, active severity, and 7-stage response workflow.",
    path: "/",
    target: "overview-banner",
  },
  {
    title: "2. Review affected regions",
    purpose: "Inspect which neighbourhoods and relief camps are affected, along with population estimates and access conditions.",
    path: "/emergencies",
    target: "incident-register",
  },
  {
    title: "3. Identify critical supply shortages",
    purpose: "Check what each relief camp urgently needs and where warehouse stock gaps exist before planning deliveries.",
    path: "/requests",
    target: "requests-table",
  },
  {
    title: "4. Generate an AI response plan",
    purpose: "Start the seven AI specialists to analyse weather, demand, stock, vehicles, and routes for this emergency.",
    path: "/ai",
    target: "ai-run-button",
  },
  {
    title: "5. Observe actual agent collaboration",
    purpose: "Watch each specialist pass validated findings to the next stage before proposing relief orders.",
    path: "/ai",
    target: "ai-pipeline",
  },
  {
    title: "6. Review proposed deliveries",
    purpose: "Inspect who supplies what, which vehicle will carry it, and what route it will take before committing stock.",
    path: "/plans",
    target: "plans-queue",
  },
  {
    title: "7. Approve the response plan",
    purpose: "Approve a proposed relief order so the warehouse reserves the required stock for dispatch.",
    path: "/plans",
    target: "plans-queue",
  },
  {
    title: "8. Monitor simulated vehicles",
    purpose: "Dispatch the approved order and start the simulated GPS clock to watch the vehicle move along its route.",
    path: "/fleet",
    target: "gps-controls",
  },
  {
    title: "9. Introduce a road blockage",
    purpose: "Simulate a flooded road closure along the active vehicle corridor to test how the system responds.",
    path: "/simulator",
    target: "simulator-controls",
  },
  {
    title: "10. Watch autonomous replanning",
    purpose: "The Route Planner and Relief Coordinator automatically re-evaluate the blocked shipment and prepare an alternative.",
    path: "/ai",
    target: "ai-pipeline",
  },
  {
    title: "11. Review and approve the revised plan",
    purpose: "Compare the original and revised routes side-by-side, then approve the safe diversion.",
    path: "/simulator",
    target: "plan-comparison",
  },
  {
    title: "12. Complete the simulated delivery",
    purpose: "Confirm delivery receipt to update camp demand fulfilment, release the vehicle, and record the audit entry.",
    path: "/plans",
    target: "plans-queue",
  },
];

export function GuidedDemo({ label = "Start Guided Demo", variant = "primary" }: { label?: string; variant?: "primary" | "secondary" }) {
  const startTour = useInterface(state => state.startTour);
  const updatePreferences = useOperations(state => state.updatePreferences);
  return <Button variant={variant} onClick={() => { updatePreferences({ operationId }); startTour(); }}>
    <Play size={15} aria-hidden /> {label}
  </Button>;
}

export function GuidedTourOverlay() {
  const tour = useInterface(state => state.tour);
  const setTour = useInterface(state => state.setTour);
  const resetTour = useInterface(state => state.resetTour);
  const state = useOperations();
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const scenario = state.scenario;
  const current = steps[tour.step] ?? steps[0];
  const workflow = scenario.workflows?.find(row => row.id === tour.workflowId);
  const candidates = scenario.orders.filter(order => workflow?.orderIds.includes(order.id));
  const selected = candidates.find(row => row.id === tour.orderId) ?? candidates[0] ?? scenario.orders.find(order => order.status === "Pending approval");
  const comparison = scenario.comparison?.assignments?.some(assignment => assignment.orderId === selected?.id) ? scenario.comparison : scenario.comparison;

  useEffect(() => {
    if (!tour.open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector(".dialog-content")) setTour({ open: false });
    };
    window.addEventListener("keydown", onKey);
    document.querySelectorAll(".tour-highlight").forEach(el => el.classList.remove("tour-highlight"));
    if (current.target) {
      const target = document.querySelector(`[data-tour="${current.target}"]`);
      if (target) {
        target.classList.add("tour-highlight");
        target.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
    return () => {
      window.removeEventListener("keydown", onKey);
      document.querySelectorAll(".tour-highlight").forEach(el => el.classList.remove("tour-highlight"));
    };
  }, [tour.open, tour.step, pathname, current.target, setTour]);

  if (!tour.open) return null;

  function goToStep(nextStep: number) {
    const clamped = Math.max(0, Math.min(steps.length - 1, nextStep));
    setNotice("");
    setTour({ step: clamped });
    const targetPath = steps[clamped].path;
    if (pathname !== targetPath) router.push(targetPath);
  }

  async function act() {
    setBusy(true);
    try {
      if (tour.step === 3) {
        const run = await state.runSwarm(operationId);
        if (run.ok && run.id) setTour({ workflowId: run.id, step: 4 });
        setNotice(run.message);
      } else if (selected) {
        const change = async (target: OrderStatus) => state.changeOrder(
          selected.id, target, target === "Assigned" ? selected.suggestedVehicleId : undefined,
          undefined, target === "Approved" && !!selected.reviewNote,
        );
        const status = selected.status;
        if (tour.step === 6 && status === "Pending approval") {
          setNotice((await change("Approved")).message);
        }
        if (tour.step === 7) {
          if (status === "Approved") {
            const assigned = await change("Assigned");
            if (!assigned.ok) { setNotice(assigned.message); return; }
          }
          const dispatched = await change("Dispatched");
          setNotice(dispatched.message);
          if (dispatched.ok && !scenario.tracking?.startedAt) await state.tracking("start");
        }
        if (tour.step === 8 && selected.routeId) {
          setNotice((await state.runSimulation({ type: "road-block", restrictionId: selected.routeId })).message);
        }
        if (tour.step === 10) {
          setNotice((await state.runSimulation({ type: "approve-plan" })).message);
        }
        if (tour.step === 11) {
          setNotice((await change("Delivered")).message);
        }
      }
    } finally { setBusy(false); }
  }

  const actionLabel =
    tour.step === 3 ? "Run AI Coordination"
    : tour.step === 6 && selected?.status === "Pending approval" ? (selected.reviewNote ? "Acknowledge review & approve" : `Approve ${selected.id}`)
    : tour.step === 7 && (selected?.status === "Approved" || selected?.status === "Assigned") ? `Dispatch ${selected.id} & start GPS`
    : tour.step === 8 && selected?.routeId && ["In transit", "Dispatched"].includes(selected.status) ? "Simulate road blockage"
    : tour.step === 10 && comparison && !comparison.approved && !comparison.rejected ? "Approve revised route plan"
    : tour.step === 11 && selected?.status === "In transit" ? `Confirm ${selected.id} delivered`
    : undefined;

  return <aside className="tour-floating" aria-label="Guided product tour" role="region">
    <div className="inline-actions" style={{ justifyContent: "space-between" }}>
      <div className="inline-actions">
        <Badge tone="sky">Guided Tour · {tour.step + 1} / {steps.length}</Badge>
        {workflow && <Badge>{workflow.status}</Badge>}
        {pathname !== current.path && <Button variant="ghost" onClick={() => router.push(current.path)}>Open step page</Button>}
      </div>
      <IconButton label="Exit guided tour" onClick={() => setTour({ open: false })}><X size={16} /></IconButton>
    </div>
    <Progress value={((tour.step + 1) / steps.length) * 100} label="Guided product tour progress" />
    <div>
      <strong style={{ fontSize: 15, display: "block" }}>{current.title}</strong>
      <p style={{ margin: "3px 0 0", fontSize: 13, color: "var(--secondary)" }}>{current.purpose}</p>
    </div>
    {tour.step >= 5 && candidates.length > 0 && <div className="inline-actions">
      <label className="field" style={{ flex: 1, minWidth: 190 }}>
        <span>Tracked proposal order</span>
        <select aria-label="Guided relief order" value={selected?.id ?? ""} onChange={event => setTour({ orderId: event.target.value })} disabled={tour.step >= 7}
          style={{ border: "1px solid var(--border)", borderRadius: 6, padding: "5px 8px", background: "var(--surface)" }}>
          {candidates.map(order => <option key={order.id} value={order.id}>{order.id} · {order.status}</option>)}
        </select>
      </label>
    </div>}
    {tour.step >= 9 && comparison && <div className="notice">
      <span><strong>Route comparison:</strong> Original {comparison.original.minutes} min → Revised {comparison.revised.minutes} min ({comparison.impacted ?? 0} affected orders)</span>
    </div>}
    {notice && <p role="status" className="muted" style={{ margin: 0, fontSize: 12.5 }}>{notice}</p>}
    <div className="inline-actions" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
      <div className="inline-actions">
        <Button disabled={busy || tour.step === 0} onClick={() => goToStep(tour.step - 1)}><ArrowLeft size={14} /> Back</Button>
        <Button disabled={busy || tour.step === steps.length - 1} onClick={() => goToStep(tour.step + 1)}>Next <ArrowRight size={14} /></Button>
        <Button variant="ghost" disabled={busy || tour.step === steps.length - 1} onClick={() => goToStep(tour.step + 1)}><SkipForward size={14} /> Skip</Button>
        <Button variant="ghost" disabled={busy} onClick={() => { resetTour(); router.push("/"); }}><RotateCcw size={14} /> Restart</Button>
      </div>
      <div className="inline-actions">
        {actionLabel && <Button variant="primary" disabled={busy} onClick={() => void act()}>{busy ? "Working…" : actionLabel}</Button>}
        <Button variant="ghost" onClick={() => setTour({ open: false })}>Exit</Button>
      </div>
    </div>
  </aside>;
}
