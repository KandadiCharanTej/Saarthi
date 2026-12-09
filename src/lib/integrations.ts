import type { Coordinates, DeliveryRoute, EmergencyIncident, RoadRestriction, Vehicle } from "@/types/operations";

export interface WeatherObservation {
  location: Coordinates;
  observedAt: string;
  temperatureC: number;
  conditions: string;
  warnings: string[];
}

export interface WeatherProvider {
  observe(location: Coordinates, signal?: AbortSignal): Promise<WeatherObservation>;
}

export interface RoutingProvider {
  alternatives(input: {
    origin: Coordinates;
    destination: Coordinates;
    restrictions: readonly RoadRestriction[];
  }, signal?: AbortSignal): Promise<Pick<DeliveryRoute, "path" | "minutes" | "restriction">[]>;
}

export interface VehiclePositionFeed {
  subscribe(onPosition: (position: Pick<Vehicle, "id" | "location" | "area" | "updated">) => void): () => void;
}

export interface DisasterIntelligenceProvider {
  assess(incident: Readonly<EmergencyIncident>, weather: WeatherObservation, signal?: AbortSignal):
    Promise<Pick<EmergencyIncident, "severity" | "risk" | "infrastructure" | "recommendation">>;
}
