import { NextResponse } from "next/server";
import { persistenceMode } from "@/server/http";
import { geminiConfig } from "@/server/services/gemini";
import { externalRouting } from "@/server/services/external-routing";

export const dynamic = "force-dynamic";

export function GET() {
  const gemini = geminiConfig();
  const persistence = persistenceMode();
  return NextResponse.json({
    mode: "demonstration",
    persistence,
    configured: {
      gemini: Boolean(gemini.key),
      weather: Boolean(process.env.WEATHER_API_KEY),
      routing: Boolean(process.env.ROUTING_API_KEY),
      sharedStore: persistence === "supabase" || persistence === "redis",
    },
    swarm: { mode: gemini.key ? "gemini-configured" : "deterministic", model: gemini.key ? gemini.model : null },
    integrations: { routing: externalRouting.health(), events: persistence === "supabase" ? "Supabase shared Postgres" : persistence === "redis" ? "Managed Redis session store" : "SQLite audit trail", simulation: "Scenario clock available" },
  }, { headers: { "Cache-Control": "no-store" } });
}
