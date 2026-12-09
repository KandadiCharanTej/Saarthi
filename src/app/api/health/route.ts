import { DatabaseSync } from "node:sqlite";
import { getRepository } from "@/server/db/repository";
import { publicDemo } from "@/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export function GET() {
  try {
    if (publicDemo()) {
      const db = new DatabaseSync(":memory:");
      try { db.prepare("SELECT 1").get(); } finally { db.close(); }
    } else {
      getRepository().snapshot();
    }
    return Response.json({ status: "ok", database: "sqlite", exercise: "SafeReach" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
