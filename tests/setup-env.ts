import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Runs before every test file and before its imports: tests never see the real data folder or a remote database.
// (A test file's own `process.env.NB_DATA_DIR = ...` line runs after its static imports, which is too late.)
process.env.NB_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nb-test-"));
delete process.env.DATABASE_URL;
delete process.env.DATABASE_AUTH_TOKEN;
delete process.env.TELEGRAM_BOT_TOKEN;
