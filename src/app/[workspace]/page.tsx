import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { workspaceLinks } from "@/components/layout/navigation";
import { Disasters } from "@/components/workspaces/disasters";
import { Demand } from "@/components/workspaces/demand";
import { Suppliers } from "@/components/workspaces/suppliers";
import { Fleet, MapWorkspace, Routes } from "@/components/workspaces/map-workspaces";
import { Orders } from "@/components/workspaces/orders";
import { Swarm } from "@/components/workspaces/swarm";
import { Alerts, Analytics, Settings } from "@/components/workspaces/system";
import { CrisisWorkspace } from "@/components/workspaces/simulation";

const screens = {
  disasters: Disasters, map: MapWorkspace, demand: Demand, suppliers: Suppliers, fleet: Fleet, routes: Routes,
  operations: Orders, swarm: Swarm, analytics: Analytics, alerts: Alerts, settings: Settings, simulation: CrisisWorkspace,
};
type PageProps = { params: Promise<{ workspace: string }> };
export const dynamicParams = false;
export function generateStaticParams() { return Object.keys(screens).map(workspace => ({ workspace })); }
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { workspace } = await params;
  return { title: workspaceLinks.find(entry => entry.path === `/${workspace}`)?.label ?? "Workspace" };
}
export default async function Workspace({ params }: PageProps) {
  const { workspace } = await params;
  if (!Object.hasOwn(screens, workspace)) notFound();
  const Screen = screens[workspace as keyof typeof screens];
  return <Suspense fallback={<div className="workspace-loading" role="status">Loading workspace…</div>}><Screen /></Suspense>;
}
