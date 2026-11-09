import { all } from "./db";

export type SearchHit = { kind: "client" | "project" | "document" | "register" | "bill" | "followup" | "file"; id: string; title: string; sub: string; href: string };

/** Escape LIKE wildcards so a search for "50%" means the text "50%". */
function like(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Plain text search across everything stored. Never sends anything to an AI. */
export async function search(query: string, limit = 12): Promise<SearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const l = like(q);
  const E = "ESCAPE '\\'";
  const [clients, projects, docs, entries, bills, followups, files] = await Promise.all([
    all<{ id: string; name: string; contact_name: string | null }>(
      `SELECT id, name, contact_name FROM clients WHERE name LIKE ? ${E} OR contact_name LIKE ? ${E} OR contact_email LIKE ? ${E} OR gstin LIKE ? ${E} LIMIT ?`,
      [l, l, l, l, limit],
    ),
    all<{ id: string; name: string; client_name: string }>(
      `SELECT p.id, p.name, c.name AS client_name FROM projects p JOIN clients c ON c.id=p.client_id WHERE p.name LIKE ? ${E} OR p.summary LIKE ? ${E} LIMIT ?`,
      [l, l, limit],
    ),
    all<{ id: string; title: string; doc_type: string; project_name: string }>(
      `SELECT d.id, d.title, d.doc_type, p.name AS project_name FROM documents d JOIN projects p ON p.id=d.project_id WHERE d.title LIKE ? ${E} OR d.doc_type LIKE ? ${E} LIMIT ?`,
      [l, l, limit],
    ),
    all<{ code: string; text: string; project_id: string; project_name: string; status: string }>(
      `SELECT r.code, r.text, r.project_id, p.name AS project_name, r.status FROM register_entries r JOIN projects p ON p.id=r.project_id
       WHERE r.text LIKE ? ${E} OR r.code LIKE ? ${E} OR r.source LIKE ? ${E} ORDER BY r.status='active' DESC LIMIT ?`,
      [l, l, l, limit],
    ),
    all<{ id: string; kind: string; number: string | null; title: string; client_name: string }>(
      `SELECT b.id, b.kind, b.number, b.title, c.name AS client_name FROM bills b JOIN clients c ON c.id=b.client_id
       WHERE b.number LIKE ? ${E} OR b.title LIKE ? ${E} LIMIT ?`,
      [l, l, limit],
    ),
    all<{ id: string; text: string; due_on: string; done_at: string | null }>(`SELECT id, text, due_on, done_at FROM followups WHERE text LIKE ? ${E} LIMIT ?`, [l, limit]),
    all<{ id: string; name: string; project_id: string; project_name: string }>(
      `SELECT f.id, f.name, f.project_id, p.name AS project_name FROM files f JOIN projects p ON p.id=f.project_id WHERE f.name LIKE ? ${E} OR f.note LIKE ? ${E} LIMIT ?`,
      [l, l, limit],
    ),
  ]);
  return [
    ...clients.map((c) => ({ kind: "client" as const, id: c.id, title: c.name, sub: c.contact_name ?? "Client", href: `/clients/${c.id}` })),
    ...projects.map((p) => ({ kind: "project" as const, id: p.id, title: p.name, sub: p.client_name, href: `/projects/${p.id}` })),
    ...docs.map((d) => ({ kind: "document" as const, id: d.id, title: d.title, sub: `${d.doc_type} · ${d.project_name}`, href: `/documents/${d.id}` })),
    ...entries.map((e) => ({ kind: "register" as const, id: `${e.project_id}:${e.code}`, title: `${e.code}: ${e.text.slice(0, 120)}`, sub: `${e.project_name}${e.status !== "active" ? ` · ${e.status}` : ""}`, href: `/projects/${e.project_id}/register` })),
    ...bills.map((b) => ({ kind: "bill" as const, id: b.id, title: b.number ?? `Draft ${b.kind}`, sub: `${b.title} · ${b.client_name}`, href: `/billing/${b.id}` })),
    ...followups.map((f) => ({ kind: "followup" as const, id: f.id, title: f.text, sub: `${f.done_at ? "Done" : "Due"} ${f.due_on}`, href: `/followups` })),
    ...files.map((f) => ({ kind: "file" as const, id: f.id, title: f.name, sub: f.project_name, href: `/projects/${f.project_id}/files` })),
  ];
}
