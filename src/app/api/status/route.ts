import { NextResponse } from "next/server";
import { geminiConfig } from "@/server/services/gemini";
import { externalRouting } from "@/server/services/external-routing";

export const dynamic = "force-dynamic";

export function GET() {
  const gemini = geminiConfig();
  return NextResponse.json({
    mode: "demonstration",
    configured: {
      gemini: Boolean(gemini.key),
      weather: Boolean(process.env.WEATHER_API_KEY),
      routing: Boolean(process.env.ROUTING_API_KEY),
    },
    swarm: { mode: gemini.key ? "gemini-configured" : "deterministic", model: gemini.key ? gemini.model : null },
    integrations: { routing: externalRouting.health(), events: "SQLite audit trail", simulation: "Scenario clock available" },
  }, { headers: { "Cache-Control": "no-store" } });
}
