/**
 * Centralised operational and infrastructure constants for Saarthi.
 * Keeps planning, routing, simulation, telemetry, and rate-limit bounds consistent.
 */

export const BLOCKAGE_PROXIMITY_KM = 0.32;
export const SIMULATED_ROAD_SPEED_KMH = 28;
export const BASE_DISPATCH_OVERHEAD_MIN = 4;
export const DEFAULT_LOW_STOCK_THRESHOLD = 50;

export const DEFAULT_GPS_SPEED = 30;
export const GPS_SPEED_OPTIONS = [1, 10, 30, 60, 120] as const;

export const WEATHER_CACHE_TTL_MS = 300_000;
export const WEATHER_MANUAL_COOLDOWN_MS = 30_000;

export const SWARM_WORKFLOW_BUDGET_MS = 55_000;
export const SWARM_POLL_ACTIVE_MS = 575;
export const SWARM_POLL_IDLE_MS = 2_200;

export const PUBLIC_SESSION_LIFETIME_MS = 60 * 60 * 1000;
export const PUBLIC_MAX_SESSIONS = 32;
