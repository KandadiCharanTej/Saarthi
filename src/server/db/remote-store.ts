import { seedScenario } from "./seed";
import type { ScenarioRepository, Snapshot } from "./repository";
import type { Scenario } from "@/types/operations";

export type StoreResult = { ok: true; message: string; id?: string } | { ok: false; message: string };
export type StoreMutation = { scenario: Scenario; result: StoreResult; payload?: unknown };
export type StoreReceipt = { result: StoreResult; payload?: unknown; replayed?: boolean };
export type MutationInput = { id: string; signature: string; revision?: number };
export type AsyncScenarioStore = {
  snapshot(atRevision?: number): Promise<Snapshot | undefined>;
  mutate(receipt: MutationInput, operation: (previous: Scenario) => StoreMutation): Promise<Snapshot & StoreReceipt>;
  close?(): Promise<void> | void;
};

type ReceiptRecord = { signature: string; result: StoreReceipt; time: string };
type StoredState = { revision: number; scenario: Scenario; receipts: Record<string, ReceiptRecord>; updatedAt?: string };
type RemoteBackend =
  | { kind: "supabase"; url: string; key: string }
  | { kind: "redis"; url: string; token: string };

const MAX_RECEIPTS = 120;
const RECEIPT_TTL_MS = 86_400_000 * 7;
const SESSION_TTL_SECONDS = 86_400;
const CAS_ATTEMPTS = 5;

const REDIS_CAS_SCRIPT = `
local key = KEYS[1]
local expected = tonumber(ARGV[1])
local nextVal = ARGV[2]
local ttl = tonumber(ARGV[3])
local cur = redis.call("GET", key)
if not cur then
  if expected == 0 then
    redis.call("SET", key, nextVal, "EX", ttl)
    return 1
  end
  return 0
end
local decoded = cjson.decode(cur)
if tonumber(decoded.revision) == expected then
  redis.call("SET", key, nextVal, "EX", ttl)
  return 1
end
return 0
`;

export function remoteStoreConfig(env: Record<string, string | undefined> = process.env): RemoteBackend | undefined {
  const supaUrl = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL)?.trim().replace(/\/$/, "");
  const supaKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (supaUrl && supaKey) return { kind: "supabase", url: supaUrl, key: supaKey };

  const redisUrl = (env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL)?.trim().replace(/\/$/, "");
  const redisToken = (env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN)?.trim();
  if (redisUrl && redisToken) return { kind: "redis", url: redisUrl, token: redisToken };
  return undefined;
}

export function wrapRepository(repository: ScenarioRepository): AsyncScenarioStore {
  return {
    snapshot: async atRevision => repository.snapshot(atRevision),
    mutate: async (receipt, operation) => repository.mutate(receipt, operation),
    close: () => repository.close(),
  };
}

function pruneReceipts(receipts: Record<string, ReceiptRecord>, nowMs: number) {
  const valid = Object.entries(receipts).filter(([, entry]) => nowMs - Date.parse(entry.time) < RECEIPT_TTL_MS);
  valid.sort((a, b) => a[1].time.localeCompare(b[1].time));
  return Object.fromEntries(valid.slice(-MAX_RECEIPTS));
}

export class RemoteSessionStore implements AsyncScenarioStore {
  constructor(
    private readonly backend: RemoteBackend,
    private readonly sessionKey: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  private supaHeaders(extra: Record<string, string> = {}) {
    if (this.backend.kind !== "supabase") throw new Error("Not a Supabase backend.");
    return {
      apikey: this.backend.key,
      Authorization: `Bearer ${this.backend.key}`,
      "Content-Type": "application/json",
      ...extra,
    };
  }

  private async redisCommand<T = unknown>(args: (string | number)[]): Promise<T> {
    if (this.backend.kind !== "redis") throw new Error("Not a Redis backend.");
    const response = await this.fetcher(this.backend.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.backend.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`Redis store request failed (${response.status}).`);
    const body = await response.json() as { result?: T; error?: string };
    if (body.error) throw new Error(`Redis store error: ${body.error}`);
    return body.result as T;
  }

  async exists(): Promise<boolean> {
    if (this.backend.kind === "redis") {
      const value = await this.redisCommand<string | null>(["GET", `saarthi:session:${this.sessionKey}`]);
      return value !== null;
    }
    const query = `session_id=eq.${encodeURIComponent(this.sessionKey)}&select=session_id`;
    const response = await this.fetcher(`${this.backend.url}/rest/v1/saarthi_sessions?${query}`, {
      headers: this.supaHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`Supabase lookup failed (${response.status}).`);
    const rows = await response.json() as unknown[];
    return rows.length > 0;
  }

  private async readRaw(): Promise<StoredState | undefined> {
    if (this.backend.kind === "redis") {
      const raw = await this.redisCommand<string | null>(["GET", `saarthi:session:${this.sessionKey}`]);
      return raw ? JSON.parse(raw) as StoredState : undefined;
    }
    const query = `session_id=eq.${encodeURIComponent(this.sessionKey)}&select=revision,scenario,receipts,updated_at`;
    const response = await this.fetcher(`${this.backend.url}/rest/v1/saarthi_sessions?${query}`, {
      headers: this.supaHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`Supabase read failed (${response.status}).`);
    const rows = await response.json() as { revision: number; scenario: Scenario; receipts: Record<string, ReceiptRecord>; updated_at?: string }[];
    if (!rows.length) return undefined;
    const row = rows[0];
    return { revision: Number(row.revision), scenario: row.scenario, receipts: row.receipts ?? {}, updatedAt: row.updated_at };
  }

  private async ensureSeeded(): Promise<StoredState> {
    const existing = await this.readRaw();
    if (existing) return existing;
    const initial: StoredState = { revision: 1, scenario: seedScenario(), receipts: {}, updatedAt: new Date().toISOString() };
    if (this.backend.kind === "redis") {
      await this.redisCommand(["EVAL", REDIS_CAS_SCRIPT, 1, `saarthi:session:${this.sessionKey}`, 0, JSON.stringify(initial), SESSION_TTL_SECONDS]);
      return (await this.readRaw()) ?? initial;
    }
    const response = await this.fetcher(`${this.backend.url}/rest/v1/saarthi_sessions`, {
      method: "POST",
      headers: this.supaHeaders({ Prefer: "resolution=ignore-duplicates,return=representation" }),
      body: JSON.stringify({ session_id: this.sessionKey, revision: 1, scenario: initial.scenario, receipts: {}, updated_at: initial.updatedAt }),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`Supabase seed failed (${response.status}).`);
    return (await this.readRaw()) ?? initial;
  }

  private async compareAndSwap(expectedRevision: number, next: StoredState): Promise<boolean> {
    if (this.backend.kind === "redis") {
      const updated = await this.redisCommand<number>([
        "EVAL", REDIS_CAS_SCRIPT, 1, `saarthi:session:${this.sessionKey}`,
        expectedRevision, JSON.stringify(next), SESSION_TTL_SECONDS,
      ]);
      return Number(updated) === 1;
    }
    const query = `session_id=eq.${encodeURIComponent(this.sessionKey)}&revision=eq.${expectedRevision}`;
    const response = await this.fetcher(`${this.backend.url}/rest/v1/saarthi_sessions?${query}`, {
      method: "PATCH",
      headers: this.supaHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify({ revision: next.revision, scenario: next.scenario, receipts: next.receipts, updated_at: next.updatedAt }),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`Supabase update failed (${response.status}).`);
    const rows = await response.json() as unknown[];
    return rows.length > 0;
  }

  async snapshot(atRevision?: number): Promise<Snapshot | undefined> {
    const state = await this.ensureSeeded();
    if (atRevision !== undefined && atRevision === state.revision) return undefined;
    return { scenario: state.scenario, revision: state.revision };
  }

  async mutate(receipt: MutationInput, operation: (previous: Scenario) => StoreMutation): Promise<Snapshot & StoreReceipt> {
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
      const current = await this.ensureSeeded();
      const stored = current.receipts[receipt.id];
      if (stored) {
        if (stored.signature !== receipt.signature) {
          return { scenario: current.scenario, revision: current.revision, result: { ok: false, message: "Mutation key was already used for a different action." } };
        }
        return { scenario: current.scenario, revision: current.revision, ...stored.result, replayed: true };
      }
      if (receipt.revision !== undefined && receipt.revision !== current.revision) {
        return { scenario: current.scenario, revision: current.revision, result: { ok: false, message: "Scenario changed. Review the latest records and retry." } };
      }
      const next = operation(current.scenario);
      if (!next.result.ok) {
        return { scenario: current.scenario, revision: current.revision, result: next.result };
      }
      const nowIso = new Date().toISOString();
      const result: StoreReceipt = { result: next.result, payload: next.payload };
      const changed = next.scenario !== current.scenario;
      const nextRevision = changed ? current.revision + 1 : current.revision;
      const nextReceipts = pruneReceipts({ ...current.receipts, [receipt.id]: { signature: receipt.signature, result, time: nowIso } }, Date.now());
      const committed = await this.compareAndSwap(current.revision, {
        revision: nextRevision,
        scenario: changed ? next.scenario : current.scenario,
        receipts: nextReceipts,
        updatedAt: nowIso,
      });
      if (committed) {
        return { scenario: changed ? next.scenario : current.scenario, revision: nextRevision, ...result };
      }
    }
    const latest = await this.ensureSeeded();
    return { scenario: latest.scenario, revision: latest.revision, result: { ok: false, message: "Concurrent operational update occurred. Retry shortly." } };
  }
}
