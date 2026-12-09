import { Activity, AlertTriangle, BarChart3, Boxes, ClipboardCheck, Crosshair, FlaskConical, HelpCircle, ListChecks, Map, Settings2, Truck, Workflow } from "lucide-react";

export const navigation = [
  {
    title: "Overview",
    items: [
      { label: "Operations Overview", path: "/", icon: Activity },
    ],
  },
  {
    title: "Emergency Response",
    items: [
      { label: "Active Emergencies", path: "/emergencies", icon: AlertTriangle },
      { label: "Response Plans", path: "/plans", icon: ClipboardCheck },
    ],
  },
  {
    title: "Logistics",
    items: [
      { label: "Relief Requests", path: "/requests", icon: ListChecks },
      { label: "Suppliers & Inventory", path: "/suppliers", icon: Boxes },
      { label: "Fleet & Deliveries", path: "/fleet", icon: Truck },
      { label: "Routes & Map", path: "/routes", icon: Map },
    ],
  },
  {
    title: "Intelligence",
    items: [
      { label: "AI Coordination", path: "/ai", icon: Workflow },
      { label: "Crisis Simulator", path: "/simulator", icon: FlaskConical },
      { label: "Reports & Activity", path: "/reports", icon: BarChart3 },
    ],
  },
  {
    title: "System",
    items: [
      { label: "Help & Guide", path: "/help", icon: HelpCircle },
      { label: "Settings", path: "/settings", icon: Settings2 },
    ],
  },
];

export const workspaceLinks = navigation.flatMap(group => group.items);
export const OperationIcon = Crosshair;

export const legacyPathLabels: Record<string, string> = {
  "/disasters": "Active Emergencies",
  "/operations": "Response Plans",
  "/demand": "Relief Requests",
  "/map": "Routes & Map",
  "/swarm": "AI Coordination",
  "/simulation": "Crisis Simulator",
  "/analytics": "Reports & Activity",
  "/alerts": "Reports & Activity",
};
