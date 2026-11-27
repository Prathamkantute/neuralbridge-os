import { createClient, type Client, type InValue } from "@libsql/client";
import { randomUUID } from "node:crypto";
import { DATA_DIR, ensureDir } from "./paths";
import { COLUMN_MIGRATIONS, SCHEMA } from "./schema";
import path from "node:path";

type Row = Record<string, unknown>;

declare global {
  // Survive Next.js dev-mode module reloads without opening a second connection.
  var __nbDb: Promise<Client> | undefined;
}

function databaseUrl(): string {
  // Local SQLite by default. Set DATABASE_URL=libsql://<db>.turso.io + DATABASE_AUTH_TOKEN to move to Turso.
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  ensureDir(DATA_DIR);
  return "file:" + path.join(DATA_DIR, "neuralbridge.db");
}

async function open(): Promise<Client> {
  const client = createClient({
    url: databaseUrl(),
    authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  });
  await client.execute("PRAGMA foreign_keys = ON");
  for (const stmt of SCHEMA) await client.execute(stmt);
  for (const m of COLUMN_MIGRATIONS) {
    const cols = await client.execute(`PRAGMA table_info(${m.table})`);
    if (!cols.rows.some((r) => r.name === m.column)) await client.execute(m.ddl);
  }
  // A task that was running when the app stopped can't still be running.
  await client.execute({
    sql: "UPDATE tasks SET status='interrupted', error='The app stopped while this task was running. Resume it to continue from the failed step.', updated_at=? WHERE status='running'",
    args: [now()],
  });
  await client.execute({
    sql: "UPDATE agent_runs SET status='failed', error='The app stopped during this run.' WHERE status='running'",
    args: [],
  });
  // Same for planning: nobody is planning it any more. Plan again picks it up.
  await client.execute({
    sql: "UPDATE tasks SET status='plan_failed', error='The app stopped while the manager was planning. Press Plan again.', updated_at=? WHERE status='planning'",
    args: [now()],
  });
  return client;
}

export function db(): Promise<Client> {
  if (!globalThis.__nbDb) globalThis.__nbDb = open();
  return globalThis.__nbDb;
}

export async function all<T = Row>(sql: string, args: InValue[] = []): Promise<T[]> {
  const res = await (await db()).execute({ sql, args });
  return res.rows.map((r) => ({ ...r }) as T);
}

export async function one<T = Row>(sql: string, args: InValue[] = []): Promise<T | undefined> {
  return (await all<T>(sql, args))[0];
}

export async function run(sql: string, args: InValue[] = []): Promise<void> {
  await (await db()).execute({ sql, args });
}

export function newId(): string {
  return randomUUID();
}

export function now(): string {
  return new Date().toISOString();
}

/** Run several writes as one transaction: all of them happen, or none do. */
export async function tx(stmts: { sql: string; args?: InValue[] }[]): Promise<void> {
  await (await db()).batch(stmts.map((s) => ({ sql: s.sql, args: s.args ?? [] })), "write");
}

/** Today's date (YYYY-MM-DD) in this computer's time zone. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
