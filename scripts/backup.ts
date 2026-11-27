/**
 * Backup of everything the app keeps: a consistent copy of the database (made with VACUUM INTO, safe while
 * the app runs) and a copy of every other file in the data folder (client files, documents, task logs).
 * It only reads the data folder; it never changes or deletes anything there.
 * Usage:  npm run backup                 (to ./backups/<date-time>/)
 *         npm run backup -- D:\Backups   (to another folder or drive)
 * Old backups are never deleted by this script. Keep at least one copy on another drive or cloud folder.
 */
import fs from "node:fs";
import path from "node:path";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* defaults */
}

async function main() {
  const { DATA_DIR } = await import("../src/lib/paths");
  if (process.env.DATABASE_URL) {
    console.log("The database is remote (DATABASE_URL). Back it up with your database provider; files are copied below.");
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = path.resolve(process.argv[2] || "backups", stamp);
  if (target.startsWith(path.resolve(DATA_DIR))) throw new Error("Choose a backup folder outside the data folder.");
  fs.mkdirSync(target, { recursive: true });

  const dbFile = path.join(DATA_DIR, "neuralbridge.db");
  if (!process.env.DATABASE_URL && fs.existsSync(dbFile)) {
    const { db } = await import("../src/lib/db");
    const client = await db();
    const out = path.join(target, "neuralbridge.db");
    await client.execute({ sql: "VACUUM INTO ?", args: [out] });
    console.log(`Database copied: ${out}`);
  }
  // Everything else; the live database files are skipped because the clean copy above replaces them.
  const skip = new Set(["neuralbridge.db", "neuralbridge.db-wal", "neuralbridge.db-shm", "neuralbridge.db-journal"]);
  let items = 0;
  for (const name of fs.existsSync(DATA_DIR) ? fs.readdirSync(DATA_DIR) : []) {
    if (skip.has(name)) continue;
    fs.cpSync(path.join(DATA_DIR, name), path.join(target, name), { recursive: true, errorOnExist: true });
    items++;
  }
  console.log(`Copied ${items} item(s) from the data folder to ${target}`);
  console.log("Check it: the folder should hold neuralbridge.db and your client folders.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
