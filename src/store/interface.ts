"use client";

import { create } from "zustand";
export type Editor =
  | { kind: "incident" | "request" | "supplier" | "vehicle"; id?: string }
  | { kind: "inventory"; id: string }
  | { kind: "order"; requestId?: string };

interface InterfaceStore {
  editor: Editor | null;
  simulation: boolean;
  focus: { page: string; id: string } | null;
  edit: (editor: Editor | null) => void;
  showSimulation: (simulation: boolean) => void;
  select: (page: string, id: string) => void;
  clearFocus: () => void;
}

export const useInterface = create<InterfaceStore>(set => ({
  editor: null, simulation: false, focus: null,
  edit: editor => set({ editor }),
  showSimulation: simulation => set({ simulation }),
  select: (page, id) => set({ focus: { page, id } }),
  clearFocus: () => set({ focus: null }),
}));
