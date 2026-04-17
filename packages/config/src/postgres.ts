import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";
import { appConfig } from "./index";

let pool: Pool | null = null;
let schemaReady = false;

function getSchemaPath() {
  const directPath = path.resolve(process.cwd(), "db", "init.sql");

  if (existsSync(directPath)) {
    return directPath;
  }

  return path.resolve(process.cwd(), "..", "..", "db", "init.sql");
}

export function isPostgresEnabled() {
  return appConfig.persistenceMode === "postgres";
}

export function getPostgresPool() {
  if (!pool) {
    if (!appConfig.postgresUrl) {
      throw new Error("POSTGRES_URL is required when PERSISTENCE_MODE=postgres");
    }

    pool = new Pool({
      connectionString: appConfig.postgresUrl
    });
  }

  return pool;
}

export async function ensurePostgresSchema() {
  if (!isPostgresEnabled() || schemaReady) {
    return;
  }

  const schemaSql = await readFile(getSchemaPath(), "utf8");
  await getPostgresPool().query(schemaSql);
  schemaReady = true;
}
