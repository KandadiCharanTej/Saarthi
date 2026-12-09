import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { legacyPathLabels, workspaceLinks } from "@/components/layout/navigation";
import { Demand } from "@/components/workspaces/demand";
import { Disasters } from "@/components/workspaces/disasters";
import { HelpGuide } from "@/components/workspaces/help";
import { Fleet, MapWorkspace, Routes } from "@/components/workspaces/map-workspaces";
import { Orders } from "@/components/workspaces/orders";
import { CrisisWorkspace } from "@/components/workspaces/simulation";
import { Suppliers } from "@/components/workspaces/suppliers";
import { Swarm } from "@/components/workspaces/swarm";
import { AlertsPage, AnalyticsPage, ReportsAndActivity, Settings } from "@/components/workspaces/system";

const screens = {
  emergencies: Disasters,
  plans: Orders,
  requests: Demand,
  suppliers: Suppliers,
  fleet: Fleet,
  routes: Routes,
  ai: Swarm,
  simulator: CrisisWorkspace,
  reports: ReportsAndActivity,
  help: HelpGuide,
  settings: Settings,
  // Legacy routes preserved so existing bookmarks, deep links, or external scripts keep working
  disasters: Disasters,
  operations: Orders,
  demand: Demand,
  map: MapWorkspace,
  swarm: Swarm,
  simulation: CrisisWorkspace,
  analytics: AnalyticsPage,
  alerts: AlertsPage,
};

type PageProps = { params: Promise<{ workspace: string }> };
export const dynamicParams = false;
export function generateStaticParams() { return Object.keys(screens).map(workspace => ({ workspace })); }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { workspace } = await params;
  const label = workspaceLinks.find(entry => entry.path === `/${workspace}`)?.label
    ?? legacyPathLabels[`/${workspace}`]
    ?? "Workspace";
  return { title: label };
}

export default async function Workspace({ params }: PageProps) {
  const { workspace } = await params;
  if (!Object.hasOwn(screens, workspace)) notFound();
  const Screen = screens[workspace as keyof typeof screens];
  return <Suspense fallback={<div className="workspace-loading" role="status">Loading workspace…</div>}><Screen /></Suspense>;
}
