import { Activity, Bell, Boxes, ChartNoAxesCombined, CloudRain, Crosshair, FlaskConical, GitBranch, ListChecks, Map, PackageCheck, Settings2, Truck, Workflow } from "lucide-react";

export const navigation = [
  { title: "Command", items: [
    { label: "Command Centre", path: "/", icon: Activity },
    { label: "Disaster Intelligence", path: "/disasters", icon: CloudRain },
    { label: "Operations Map", path: "/map", icon: Map },
    { label: "Crisis Simulation", path: "/simulation", icon: FlaskConical },
  ] },
  { title: "Logistics", items: [
    { label: "Demand Management", path: "/demand", icon: ListChecks },
    { label: "Suppliers & Inventory", path: "/suppliers", icon: Boxes },
    { label: "Fleet Management", path: "/fleet", icon: Truck },
    { label: "Route Intelligence", path: "/routes", icon: GitBranch },
    { label: "Relief Operations", path: "/operations", icon: PackageCheck },
  ] },
  { title: "Intelligence", items: [
    { label: "AI Swarm Centre", path: "/swarm", icon: Workflow },
    { label: "Analytics", path: "/analytics", icon: ChartNoAxesCombined },
    { label: "Alerts & Notifications", path: "/alerts", icon: Bell },
  ] },
  { title: "System", items: [{ label: "Settings", path: "/settings", icon: Settings2 }] },
];

export const workspaceLinks = navigation.flatMap(group => group.items);
export const OperationIcon = Crosshair;
