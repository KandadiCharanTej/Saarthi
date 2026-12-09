import { existsSync } from "node:fs";
import { getRepository } from "@/server/db/repository";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const repository = getRepository();
const snapshot = repository.snapshot()!;
console.log(`SafeReach ready at revision ${snapshot.revision} with ${snapshot.scenario.requests.length} requests and ${snapshot.scenario.orders.length} orders.`);
repository.close();
