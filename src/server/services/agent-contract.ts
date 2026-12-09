import type { DisasterIntelligenceProvider, WeatherObservation, WeatherProvider } from "@/lib/integrations";
import type { assessDemand, optimise, rankSuppliers, rankVehicles } from "@/lib/planning";
import type { candidateRoutes } from "@/lib/routing";
import type { EmergencyIncident, ItemQuantity, ReliefRequest, Scenario } from "@/types/operations";

type WeatherService = WeatherProvider["observe"];
type AssessmentService = DisasterIntelligenceProvider["assess"];
export interface AgentServices {
  weather: WeatherService;
  assessDisaster: AssessmentService;
  prioritiseDemand(scenario: Scenario, request: ReliefRequest): ReturnType<typeof assessDemand>;
  selectSuppliers: typeof rankSuppliers;
  allocateFleet: typeof rankVehicles;
  planRoutes: typeof candidateRoutes;
  coordinateLogistics: typeof optimise;
}

export interface AgentFinding {
  incidentId: string;
  proposedItems: ItemQuantity[];
  evidenceRecordIds: string[];
  decisionSummary: string;
  warnings: string[];
}

/** Stage 3 providers may recommend actions. The operational service must validate and apply any approved commands. */
export interface SwarmReviewProvider {
  review(input: {
    incident: Readonly<EmergencyIncident>;
    weather?: WeatherObservation;
    allocation: ReturnType<typeof optimise>;
    revision: number;
  }, signal?: AbortSignal): Promise<AgentFinding>;
}
