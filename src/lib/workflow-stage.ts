import { metrics, requestProgress } from "@/lib/operations";
import type { Scenario } from "@/types/operations";

export type StageKey = "emergency" | "requirements" | "planning" | "review" | "approval" | "delivery" | "completion";
export type StageState = "done" | "current" | "upcoming";

export interface WorkflowStageInfo {
  key: StageKey;
  number: number;
  label: string;
  shortDescription: string;
  state: StageState;
  detail: string;
  href: string;
}

export interface OperationWorkflowSummary {
  currentStage: WorkflowStageInfo;
  stages: WorkflowStageInfo[];
  nextAction: {
    label: string;
    explanation: string;
    consequence: string;
    kind: "create-emergency" | "add-request" | "run-ai" | "review-plan" | "approve-plan" | "dispatch" | "monitor-delivery" | "review-replan" | "complete";
    href: string;
  };
  stats: {
    openRequests: number;
    criticalUnmet: number;
    pendingApproval: number;
    approvedReady: number;
    inTransit: number;
    replanningNeeded: number;
    delivered: number;
    fulfilment: number;
  };
}

export function getOperationWorkflow(scenario: Scenario, incidentId: string): OperationWorkflowSummary {
  const incident = scenario.incidents.find(entry => entry.id === incidentId) ?? scenario.incidents[0];
  const scopedRequests = scenario.requests.filter(entry => entry.incidentId === incident?.id);
  const scopedRequestIds = new Set(scopedRequests.map(entry => entry.id));
  const scopedOrders = scenario.orders.filter(entry => scopedRequestIds.has(entry.requestId));

  const data = metrics(scenario, incident?.id ?? "");
  const openRequests = scopedRequests.filter(req => requestProgress(scenario, req.id).status !== "Fulfilled").length;
  const criticalUnmet = scopedRequests.filter(req => req.priority === "Critical" && requestProgress(scenario, req.id).status !== "Fulfilled").length;
  const pendingApproval = scopedOrders.filter(order => order.status === "Pending approval").length;
  const approvedReady = scopedOrders.filter(order => ["Approved", "Assigned"].includes(order.status)).length;
  const inTransit = scopedOrders.filter(order => ["Dispatched", "In transit", "Delayed"].includes(order.status)).length;
  const replanningNeeded = scopedOrders.filter(order => ["Replanning required", "Blocked"].includes(order.status)).length;
  const delivered = scopedOrders.filter(order => order.status === "Delivered").length;
  const activeRun = scenario.workflows?.find(entry => entry.stages && entry.incidentId === incident?.id &&
    ["Queued", "Running", "Analysing", "Coordinating", "Validating", "Replanning"].includes(entry.status));
  const hasComparisonPending = Boolean(scenario.comparison && !scenario.comparison.approved && !scenario.comparison.rejected);

  const hasEmergency = Boolean(incident);
  const hasRequirements = scopedRequests.length > 0;
  const hasActiveOrCompletedAi = Boolean(activeRun || scenario.workflows?.some(w => w.incidentId === incident?.id && w.stages));
  const hasProposals = scopedOrders.some(o => o.status !== "Cancelled");
  const hasApproved = scopedOrders.some(o => ["Approved", "Assigned", "Dispatched", "In transit", "Delayed", "Replanning required", "Blocked", "Delivered"].includes(o.status));
  const hasDeliveryStarted = inTransit > 0 || replanningNeeded > 0 || delivered > 0;
  const isComplete = hasRequirements && openRequests === 0 && pendingApproval === 0 && approvedReady === 0 && inTransit === 0 && replanningNeeded === 0 && delivered > 0;

  let currentKey: StageKey = "emergency";
  if (!hasEmergency) currentKey = "emergency";
  else if (!hasRequirements) currentKey = "requirements";
  else if (activeRun) currentKey = "planning";
  else if (replanningNeeded > 0 || hasComparisonPending) currentKey = "review";
  else if (pendingApproval > 0) currentKey = "approval";
  else if (isComplete) currentKey = "completion";
  else if (hasDeliveryStarted || approvedReady > 0) currentKey = "delivery";
  else if (hasProposals || hasActiveOrCompletedAi) currentKey = "review";
  else currentKey = "planning";

  const orderOfKeys: StageKey[] = ["emergency", "requirements", "planning", "review", "approval", "delivery", "completion"];
  const currentIdx = orderOfKeys.indexOf(currentKey);

  const definitions: Omit<WorkflowStageInfo, "state">[] = [
    {
      key: "emergency", number: 1, label: "Emergency",
      shortDescription: "Register or select the active incident and affected zones.",
      detail: incident ? `${incident.name} (${incident.severity})` : "No active emergency selected",
      href: "/emergencies",
    },
    {
      key: "requirements", number: 2, label: "Requirements",
      shortDescription: "Identify relief camps and essential supplies needed.",
      detail: `${scopedRequests.length} requests (${criticalUnmet} critical unmet)`,
      href: "/requests",
    },
    {
      key: "planning", number: 3, label: "Response Planning",
      shortDescription: "AI specialists analyse demand, suppliers, fleet, and routes.",
      detail: activeRun ? `Running: ${activeRun.currentAgent ?? activeRun.status}` : hasActiveOrCompletedAi ? "Analysis completed" : "Ready to generate plan",
      href: "/ai",
    },
    {
      key: "review", number: 4, label: "Review",
      shortDescription: "Inspect proposed supply sources, vehicles, and routes.",
      detail: hasComparisonPending ? "Revised diversion awaiting review" : `${pendingApproval} proposed orders`,
      href: "/plans",
    },
    {
      key: "approval", number: 5, label: "Approval",
      shortDescription: "Operator approves or rejects the plan to reserve stock.",
      detail: pendingApproval > 0 ? `${pendingApproval} waiting for approval` : hasApproved ? "Plan approved" : "Pending proposals",
      href: "/plans",
    },
    {
      key: "delivery", number: 6, label: "Delivery",
      shortDescription: "Dispatch assigned vehicles and monitor simulated GPS progress.",
      detail: replanningNeeded > 0 ? `${replanningNeeded} need replanning` : `${inTransit} in transit · ${approvedReady} ready`,
      href: "/fleet",
    },
    {
      key: "completion", number: 7, label: "Completion",
      shortDescription: "Confirm delivery receipt and review remaining demand.",
      detail: `${delivered} delivered · ${data.fulfilment}% fulfilled`,
      href: "/reports",
    },
  ];

  const stages: WorkflowStageInfo[] = definitions.map((def, idx) => ({
    ...def,
    state: isComplete && def.key === "completion"
      ? "done"
      : idx < currentIdx ? "done" : idx === currentIdx ? "current" : "upcoming",
  }));

  let nextAction: OperationWorkflowSummary["nextAction"];
  if (!hasEmergency) {
    nextAction = {
      label: "Create New Emergency",
      explanation: "Register an incident location, severity, and affected areas to begin.",
      consequence: "Creates the incident record and unlocks supply planning.",
      kind: "create-emergency",
      href: "/emergencies",
    };
  } else if (!hasRequirements) {
    nextAction = {
      label: "Add Relief Request",
      explanation: "Record what supplies each relief camp urgently needs.",
      consequence: "Enables AI specialists to match stock and vehicles.",
      kind: "add-request",
      href: "/requests",
    };
  } else if (activeRun) {
    nextAction = {
      label: "View AI Coordination",
      explanation: "Specialists are currently analysing weather, demand, stock, and routes.",
      consequence: "When finished, proposed relief orders will appear for your review.",
      kind: "run-ai",
      href: "/ai",
    };
  } else if (replanningNeeded > 0 || hasComparisonPending) {
    nextAction = {
      label: hasComparisonPending ? "Review Revised Plan" : "Replan Affected Deliveries",
      explanation: hasComparisonPending
        ? "A disruption occurred and the AI prepared a revised route comparison."
        : "Active shipments are blocked or require a new vehicle or route.",
      consequence: "Compare original vs. revised routes and approve safe continuation.",
      kind: "review-replan",
      href: "/simulator",
    };
  } else if (pendingApproval > 0) {
    nextAction = {
      label: "Review Response Plan",
      explanation: `${pendingApproval} AI-proposed relief ${pendingApproval === 1 ? "order awaits" : "orders await"} operator verification.`,
      consequence: "Approving reserves warehouse stock so vehicles can be dispatched.",
      kind: "approve-plan",
      href: "/plans",
    };
  } else if (approvedReady > 0) {
    nextAction = {
      label: "Assign & Dispatch Vehicles",
      explanation: `${approvedReady} approved ${approvedReady === 1 ? "order is" : "orders are"} ready for vehicle assignment and dispatch.`,
      consequence: "Issues reserved stock once and starts simulated GPS tracking.",
      kind: "dispatch",
      href: "/plans",
    };
  } else if (inTransit > 0) {
    nextAction = {
      label: "Monitor Active Deliveries",
      explanation: `${inTransit} ${inTransit === 1 ? "vehicle is" : "vehicles are"} currently en route to relief camps.`,
      consequence: "Track live simulated positions, test disruptions, or confirm delivery.",
      kind: "monitor-delivery",
      href: "/fleet",
    };
  } else if (isComplete) {
    nextAction = {
      label: "View Operational Report",
      explanation: "All active deliveries are complete. Inspect fulfilment and audit logs.",
      consequence: "Review performance metrics or test another scenario in Crisis Simulator.",
      kind: "complete",
      href: "/reports",
    };
  } else {
    nextAction = {
      label: "Generate Response Plan",
      explanation: "Run the collaborative AI specialists to match open requirements with stock and vehicles.",
      consequence: "Produces validated delivery proposals for your approval before stock is reserved.",
      kind: "run-ai",
      href: "/ai",
    };
  }

  return {
    currentStage: stages[currentIdx],
    stages,
    nextAction,
    stats: {
      openRequests,
      criticalUnmet,
      pendingApproval,
      approvedReady,
      inTransit,
      replanningNeeded,
      delivered,
      fulfilment: data.fulfilment,
    },
  };
}
