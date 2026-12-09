"use client";

import { create } from "zustand";
import type { ResourceId } from "@/types/operations";

export type Editor =
  | { kind: "incident" | "request" | "supplier" | "vehicle" | "region"; id?: string }
  | { kind: "camp"; id?: string; incidentId?: string }
  | { kind: "inventory"; id: string; resource?: ResourceId }
  | { kind: "order"; requestId?: string; id?: string };

interface TourState {
  open: boolean;
  step: number;
  workflowId: string;
  orderId: string;
}

interface InterfaceStore {
  editor: Editor | null;
  simulation: boolean;
  focus: { page: string; id: string } | null;
  welcomeDismissed: boolean;
  tour: TourState;
  edit: (editor: Editor | null) => void;
  showSimulation: (simulation: boolean) => void;
  select: (page: string, id: string) => void;
  clearFocus: () => void;
  dismissWelcome: (dismissed?: boolean) => void;
  setTour: (patch: Partial<TourState>) => void;
  startTour: () => void;
  resetTour: () => void;
}

function readWelcomeDismissed() {
  if (typeof window === "undefined") return false;
  try { return localStorage.getItem("reliefswarm-welcome-dismissed") === "1"; } catch { return false; }
}

export const useInterface = create<InterfaceStore>(set => ({
  editor: null,
  simulation: false,
  focus: null,
  welcomeDismissed: readWelcomeDismissed(),
  tour: { open: false, step: 0, workflowId: "", orderId: "" },
  edit: editor => set({ editor }),
  showSimulation: simulation => set({ simulation }),
  select: (page, id) => set({ focus: { page, id } }),
  clearFocus: () => set({ focus: null }),
  dismissWelcome: (dismissed = true) => {
    try { localStorage.setItem("reliefswarm-welcome-dismissed", dismissed ? "1" : "0"); } catch { /* ignore */ }
    set({ welcomeDismissed: dismissed });
  },
  setTour: patch => set(state => ({ tour: { ...state.tour, ...patch } })),
  startTour: () => set({ tour: { open: true, step: 0, workflowId: "", orderId: "" } }),
  resetTour: () => set(state => ({ tour: { ...state.tour, step: 0, workflowId: "", orderId: "" } })),
}));
