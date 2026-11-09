import path from "node:path";
import fs from "node:fs";

/** Root folder for everything the app stores: database, client files, documents, task outputs. */
export const DATA_DIR = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.NB_DATA_DIR || "data");

/** Folder holding agents.json, prompts and document templates. */
export const CONFIG_DIR = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.NB_CONFIG_DIR || "config");
export const TEMPLATES_DIR = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "templates");

/**
 * Join path parts under DATA_DIR and refuse anything that escapes it.
 * Every file path the app writes goes through this, so a crafted name can never
 * write outside the data folder.
 */
export function dataPath(...parts: string[]): string {
  const full = path.resolve(DATA_DIR, ...parts);
  const rel = path.relative(DATA_DIR, full);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Refusing path outside the data folder: ${parts.join("/")}`);
  }
  return full;
}

export function ensureDir(dir: string): string {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Lowercase, dash-separated, filesystem-safe name. */
export function slugify(input: string): string {
  const s = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return s || "item";
}

/** Folder for one project: data/clients/<client>/projects/<project>/ */
export function projectDir(clientSlug: string, projectSlug: string, ...rest: string[]): string {
  return dataPath("clients", clientSlug, "projects", projectSlug, ...rest);
}
