import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { PUBLIC_MAX_SESSIONS, PUBLIC_SESSION_LIFETIME_MS } from "@/lib/config";
import { remoteStoreConfig, RemoteSessionStore, wrapRepository, type AsyncScenarioStore } from "@/server/db/remote-store";
import { getRepository, ScenarioRepository } from "@/server/db/repository";

export class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export const MAX_JSON_BYTES = 48_000;
export const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;
export const jsonResponse = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE_HEADERS });
export const apiError = (status: number, message: string, issues?: unknown) => jsonResponse({ error: { message, issues } }, status);
export const validEntityId = (id: string) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(id);
export const publicDemo = () => process.env.PUBLIC_DEMO === "1" || Boolean(process.env.K_SERVICE);
const VALID_SESSION_TOKEN = /^[A-Za-z0-9_-]{24,64}$/;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function persistenceMode() {
  const remote = remoteStoreConfig();
  if (remote) return remote.kind;
  return publicDemo() ? "memory" : "sqlite";
}

export function requireSameOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") throw new RequestError(403, "Use a same-origin request.");
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("host") ?? new URL(request.url).host;
  try {
    const url = new URL(origin);
    if (url.host === host && (url.protocol === "https:" || url.protocol === "http:")) return;
  } catch { /* Invalid origin. */ }
  throw new RequestError(403, "Use a same-origin request.");
}

export async function readJson(request: Request, limit = MAX_JSON_BYTES): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    throw new RequestError(415, "Send application/json.");
  }
  if (Number(request.headers.get("content-length")) > limit) throw new RequestError(413, "Request body is too large.");
  const stream = request.body?.getReader();
  if (!stream) throw new RequestError(400, "Supply a JSON object.");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let raw = "";
  try {
    for (;;) {
      const { done, value } = await stream.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) { void stream.cancel().catch(() => undefined); throw new RequestError(413, "Request body is too large."); }
      raw += decoder.decode(value, { stream: true });
    }
    return JSON.parse(raw + decoder.decode());
  } catch (issue) {
    if (issue instanceof RequestError) throw issue;
    throw new RequestError(400, "Malformed JSON request.");
  } finally { stream.releaseLock(); }
}

export function createRateLimit(windowMs: number, maximum: number) {
  const counters = new Map<string, { first: number; count: number }>();
  return (key: string, time = Date.now()) => {
    for (const [label, entry] of counters) if (time - entry.first >= windowMs) counters.delete(label);
    const counter = counters.get(key);
    if (!counter) { counters.set(key, { first: time, count: 1 }); return true; }
    if (counter.count >= maximum) return false;
    counter.count++;
    return true;
  };
}
const newSessionBudget = createRateLimit(60_000, 12);
const aiTotalBudget = createRateLimit(60_000, 8);
const aiSessionBudget = createRateLimit(60_000, 3);
const mutationsBudget = createRateLimit(60_000, 40);
const analysisBudget = createRateLimit(60_000, 24);
const sessionLifetime = PUBLIC_SESSION_LIFETIME_MS;
const maxSessions = PUBLIC_MAX_SESSIONS;
const cookieName = "reliefswarm-demo";
interface Session { repository: ScenarioRepository; touched: number }
const registry = globalThis as typeof globalThis & { safeReachPublicSessions?: Map<string, Session> };
const sessions = registry.safeReachPublicSessions ??= new Map<string, Session>();

export async function requestSession({ create = true }: { create?: boolean } = {}): Promise<{ repository: AsyncScenarioStore; id: string; scope?: string }> {
  const remote = remoteStoreConfig();
  if (!publicDemo()) {
    return remote
      ? { repository: new RemoteSessionStore(remote, "local-shared"), id: "local", scope: undefined }
      : { repository: wrapRepository(getRepository()), id: "local", scope: undefined };
  }
  const jar = await cookies();
  const time = Date.now();
  const token = jar.get(cookieName)?.value;

  if (remote) {
    if (token && VALID_SESSION_TOKEN.test(token)) {
      const store = new RemoteSessionStore(remote, hashToken(token));
      if (create || await store.exists()) {
        return { repository: store, id: token, scope: hashToken(token).slice(0, 16) };
      }
    }
    if (!create) throw new RequestError(409, "Load Operations Overview to start a new demo session.");
    if (!newSessionBudget("all", time)) throw new RequestError(429, "Demo sessions are temporarily busy. Try again shortly.");
    const freshId = randomBytes(24).toString("base64url");
    const store = new RemoteSessionStore(remote, hashToken(freshId));
    await store.snapshot();
    jar.set(cookieName, freshId, { httpOnly: true, secure: Boolean(process.env.K_SERVICE || process.env.VERCEL), sameSite: "lax", path: "/" });
    return { repository: store, id: freshId, scope: hashToken(freshId).slice(0, 16) };
  }

  for (const [id, session] of sessions) {
    if (time - session.touched > sessionLifetime) { session.repository.close(); sessions.delete(id); }
  }
  const current = token ? sessions.get(token) : undefined;
  if (current && token) {
    current.touched = time;
    return { repository: wrapRepository(current.repository), id: token, scope: hashToken(token).slice(0, 16) };
  }
  if (!create) throw new RequestError(409, "Load Operations Overview to start a new demo session.");
  if (!newSessionBudget("all", time)) throw new RequestError(429, "Demo sessions are temporarily busy. Try again shortly.");
  if (sessions.size >= maxSessions) {
    const oldest = [...sessions.entries()].sort((a, b) => a[1].touched - b[1].touched)[0];
    if (oldest) { oldest[1].repository.close(); sessions.delete(oldest[0]); }
  }
  const id = randomBytes(24).toString("base64url");
  const repository = new ScenarioRepository(":memory:");
  sessions.set(id, { repository, touched: time });
  jar.set(cookieName, id, { httpOnly: true, secure: Boolean(process.env.K_SERVICE || process.env.VERCEL), sameSite: "lax", path: "/" });
  return { repository: wrapRepository(repository), id, scope: hashToken(id).slice(0, 16) };
}

export function limitMutation(id: string) {
  if (publicDemo() && !mutationsBudget(id)) throw new RequestError(429, "Too many exercise updates. Wait a minute and retry.");
}
export function takeAiBudget(id: string) {
  return !publicDemo() || (aiSessionBudget(id) && aiTotalBudget("all"));
}
export function limitAnalysis(id: string) {
  if (publicDemo() && !analysisBudget(id)) throw new RequestError(429, "Too many analysis requests. Wait a minute and retry.");
}
