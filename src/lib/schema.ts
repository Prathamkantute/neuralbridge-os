/**
 * Database schema. Plain SQLite, so the same file works locally and on Turso later.
 * Rules baked in:
 *  - register entries are never edited or deleted, only superseded or closed
 *  - document versions are append-only
 *  - every change writes an audit row
 */
export const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    contact_name TEXT,
    contact_email TEXT,
    notes TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES clients(id),
    slug TEXT NOT NULL,
    name TEXT NOT NULL,
    summary TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    register_version INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    UNIQUE(client_id, slug)
  )`,
  `CREATE TABLE IF NOT EXISTS gate_approvals (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id),
    gate TEXT NOT NULL,
    approver TEXT NOT NULL,
    evidence TEXT NOT NULL,
    approved_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS register_entries (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id),
    code TEXT NOT NULL,
    type TEXT NOT NULL,
    text TEXT NOT NULL,
    source TEXT NOT NULL,
    consequence TEXT,
    owner TEXT,
    blocks TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    resolution TEXT,
    supersedes_code TEXT,
    superseded_by_code TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(project_id, code)
  )`,
  `CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id),
    name TEXT NOT NULL,
    stored_path TEXT NOT NULL,
    size INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    note TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id),
    doc_type TEXT NOT NULL,
    title TEXT NOT NULL,
    folder TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS document_versions (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id),
    version INTEGER NOT NULL,
    content_path TEXT NOT NULL,
    source_path TEXT,
    created_by TEXT NOT NULL,
    register_version INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    check_report TEXT,
    checked_at TEXT,
    approval_kind TEXT,
    approved_by TEXT,
    approved_at TEXT,
    approval_note TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(document_id, version)
  )`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id),
    title TEXT NOT NULL,
    instruction TEXT NOT NULL,
    status TEXT NOT NULL,
    plan TEXT,
    current_step INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY,
    project_id TEXT,
    task_id TEXT,
    document_id TEXT,
    step_index INTEGER,
    agent TEXT NOT NULL,
    provider TEXT NOT NULL,
    model TEXT,
    status TEXT NOT NULL,
    input_path TEXT,
    output_path TEXT,
    tokens_in INTEGER,
    tokens_out INTEGER,
    cost_usd REAL,
    cost_basis TEXT,
    duration_ms INTEGER,
    error TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    entity_id TEXT,
    project_id TEXT,
    detail TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS agent_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    type TEXT NOT NULL,
    agent TEXT,
    run_id TEXT,
    task_id TEXT,
    document_id TEXT,
    project_id TEXT,
    detail TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS project_parameters (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id),
    name TEXT NOT NULL,
    value TEXT NOT NULL,
    source TEXT NOT NULL,
    set_by TEXT NOT NULL,
    set_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_events_project ON agent_events(project_id, id)`,
  `CREATE INDEX IF NOT EXISTS idx_events_task ON agent_events(task_id, id)`,
  `CREATE INDEX IF NOT EXISTS idx_params_project ON project_parameters(project_id, name)`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_events BEFORE DELETE ON agent_events
    BEGIN SELECT RAISE(ABORT, 'Agent events are append-only.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_update_events BEFORE UPDATE ON agent_events
    BEGIN SELECT RAISE(ABORT, 'Agent events are append-only.'); END`,
  // Model router (docs/hq): every success or failure of a model, and every routing decision with its reasons.
  `CREATE TABLE IF NOT EXISTS provider_health (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    model_key TEXT NOT NULL,
    kind TEXT NOT NULL,
    retry_after_s INTEGER,
    detail TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_health_key ON provider_health(model_key, id)`,
  `CREATE TABLE IF NOT EXISTS route_decisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    run_id TEXT,
    agent TEXT NOT NULL,
    routing_class TEXT,
    data_class TEXT NOT NULL,
    critical INTEGER NOT NULL,
    started_by TEXT NOT NULL,
    considered TEXT NOT NULL,
    used_key TEXT,
    fallbacks INTEGER NOT NULL DEFAULT 0,
    downgraded INTEGER NOT NULL DEFAULT 0,
    est_cost_micro INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_route_run ON route_decisions(run_id)`,
  // HQ: you pausing or resuming an employee. The latest row per employee is its status.
  `CREATE TABLE IF NOT EXISTS employee_status_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    employee TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('paused','active')),
    by_name TEXT NOT NULL,
    reason TEXT
  )`,
  // The office conversation on a task: briefs, plans, questions, hand-overs, reviews, fixes, your decisions.
  `CREATE TABLE IF NOT EXISTS task_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    task_id TEXT NOT NULL,
    step INTEGER,
    from_who TEXT NOT NULL,
    to_who TEXT NOT NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    file TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_messages_task ON task_messages(task_id, id)`,
  // What Pratham taught each employee. Append-only: a lesson is retired by a new row that points at it.
  `CREATE TABLE IF NOT EXISTS employee_lessons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    employee TEXT NOT NULL,
    text TEXT NOT NULL,
    task_id TEXT,
    retires INTEGER,
    by_who TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_lessons_employee ON employee_lessons(employee, id)`,
  ...["provider_health", "route_decisions", "employee_status_log", "task_messages", "employee_lessons"].flatMap((t) => [
    `CREATE TRIGGER IF NOT EXISTS no_update_${t} BEFORE UPDATE ON ${t} BEGIN SELECT RAISE(ABORT, '${t} is append-only.'); END`,
    `CREATE TRIGGER IF NOT EXISTS no_delete_${t} BEFORE DELETE ON ${t} BEGIN SELECT RAISE(ABORT, '${t} is append-only.'); END`,
  ]),
  `CREATE TRIGGER IF NOT EXISTS no_delete_params BEFORE DELETE ON project_parameters
    BEGIN SELECT RAISE(ABORT, 'Parameter history is never deleted. Set a new value instead.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_update_params BEFORE UPDATE ON project_parameters
    BEGIN SELECT RAISE(ABORT, 'Parameter history is never edited. Set a new value instead.'); END`,
  `CREATE INDEX IF NOT EXISTS idx_register_project ON register_entries(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_docs_project ON documents(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_versions_doc ON document_versions(document_id)`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_runs_project ON agent_runs(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_project ON audit_log(project_id)`,
  // Append-only guards: the database itself refuses to delete history.
  `CREATE TRIGGER IF NOT EXISTS no_delete_register BEFORE DELETE ON register_entries
    BEGIN SELECT RAISE(ABORT, 'Register entries are never deleted. Supersede or close them.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_versions BEFORE DELETE ON document_versions
    BEGIN SELECT RAISE(ABORT, 'Document versions are never deleted.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_audit BEFORE DELETE ON audit_log
    BEGIN SELECT RAISE(ABORT, 'Audit log is append-only.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_update_audit BEFORE UPDATE ON audit_log
    BEGIN SELECT RAISE(ABORT, 'Audit log is append-only.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_reopen_register BEFORE UPDATE OF status ON register_entries
    WHEN OLD.status IN ('closed','superseded')
    BEGIN SELECT RAISE(ABORT, 'A closed or superseded register entry cannot change. Add a new entry instead.'); END`,
  `CREATE TRIGGER IF NOT EXISTS freeze_approved_versions BEFORE UPDATE ON document_versions
    WHEN OLD.status='approved'
    BEGIN SELECT RAISE(ABORT, 'Approved document versions are frozen. Edit to create a new version.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_documents BEFORE DELETE ON documents
    BEGIN SELECT RAISE(ABORT, 'Documents are never deleted.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_tasks BEFORE DELETE ON tasks
    BEGIN SELECT RAISE(ABORT, 'Tasks are never deleted. Cancel them instead.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_runs BEFORE DELETE ON agent_runs
    BEGIN SELECT RAISE(ABORT, 'Agent runs are never deleted.'); END`,
  // A gate recorded by mistake is withdrawn by a new row, never deleted. Append-only like the approvals.
  `CREATE TABLE IF NOT EXISTS gate_withdrawals (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id),
    gate TEXT NOT NULL,
    reason TEXT NOT NULL,
    withdrawn_by TEXT NOT NULL,
    withdrawn_at TEXT NOT NULL
  )`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_gate_withdrawals BEFORE DELETE ON gate_withdrawals
    BEGIN SELECT RAISE(ABORT, 'Gate withdrawals are never deleted.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_update_gate_withdrawals BEFORE UPDATE ON gate_withdrawals
    BEGIN SELECT RAISE(ABORT, 'Gate withdrawals are permanent.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_gates BEFORE DELETE ON gate_approvals
    BEGIN SELECT RAISE(ABORT, 'Gate approvals are never deleted.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_update_gates BEFORE UPDATE ON gate_approvals
    BEGIN SELECT RAISE(ABORT, 'Gate approvals are permanent.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_rewrite_register_text BEFORE UPDATE OF text, source, type, code ON register_entries
    BEGIN SELECT RAISE(ABORT, 'Register entry text is never rewritten. Supersede it instead.'); END`,
  // ---------- project workflow ----------
  `CREATE TABLE IF NOT EXISTS stage_moves (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id),
    from_stage TEXT,
    to_stage TEXT NOT NULL,
    kind TEXT NOT NULL,
    note TEXT,
    moved_by TEXT NOT NULL,
    moved_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_stage_moves_project ON stage_moves(project_id, moved_at)`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_stage_moves BEFORE DELETE ON stage_moves
    BEGIN SELECT RAISE(ABORT, 'Stage history is never deleted.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_update_stage_moves BEFORE UPDATE ON stage_moves
    BEGIN SELECT RAISE(ABORT, 'Stage history is never edited. Move the project again instead.'); END`,
  `CREATE TABLE IF NOT EXISTS checklist_ticks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id),
    stage TEXT NOT NULL,
    item TEXT NOT NULL,
    done INTEGER NOT NULL,
    note TEXT,
    ticked_by TEXT NOT NULL,
    ticked_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ticks_project ON checklist_ticks(project_id, stage, item)`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_ticks BEFORE DELETE ON checklist_ticks
    BEGIN SELECT RAISE(ABORT, 'Checklist history is never deleted.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_update_ticks BEFORE UPDATE ON checklist_ticks
    BEGIN SELECT RAISE(ABORT, 'Checklist history is never edited. Tick or untick again instead.'); END`,
  // ---------- business settings (invoice details), latest value wins ----------
  `CREATE TABLE IF NOT EXISTS business_settings (
    id TEXT PRIMARY KEY,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    set_by TEXT NOT NULL,
    set_at TEXT NOT NULL
  )`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_settings BEFORE DELETE ON business_settings
    BEGIN SELECT RAISE(ABORT, 'Settings history is never deleted.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_update_settings BEFORE UPDATE ON business_settings
    BEGIN SELECT RAISE(ABORT, 'Settings history is never edited. Save a new value instead.'); END`,
  // ---------- quotes and invoices ----------
  // Money is stored in paise (whole numbers). Tax rate in basis points (1800 = 18%).
  `CREATE TABLE IF NOT EXISTS bills (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('quote','invoice')),
    project_id TEXT NOT NULL REFERENCES projects(id),
    client_id TEXT NOT NULL REFERENCES clients(id),
    number TEXT UNIQUE,
    status TEXT NOT NULL,
    title TEXT NOT NULL,
    issue_date TEXT,
    valid_until TEXT,
    due_date TEXT,
    currency TEXT NOT NULL DEFAULT 'INR',
    tax_mode TEXT NOT NULL DEFAULT 'none' CHECK (tax_mode IN ('none','igst','cgst_sgst')),
    tax_rate_bp INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bp >= 0 AND tax_rate_bp <= 10000),
    subtotal_paise INTEGER NOT NULL DEFAULT 0,
    tax_paise INTEGER NOT NULL DEFAULT 0,
    total_paise INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    bill_from TEXT,
    bill_to TEXT,
    from_quote_id TEXT,
    status_note TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_bills_project ON bills(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_bills_client ON bills(client_id)`,
  `CREATE TABLE IF NOT EXISTS bill_lines (
    id TEXT PRIMARY KEY,
    bill_id TEXT NOT NULL REFERENCES bills(id),
    position INTEGER NOT NULL,
    description TEXT NOT NULL,
    sac TEXT,
    qty_milli INTEGER NOT NULL CHECK (qty_milli > 0),
    unit_paise INTEGER NOT NULL CHECK (unit_paise >= 0),
    amount_paise INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_lines_bill ON bill_lines(bill_id, position)`,
  `CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    bill_id TEXT NOT NULL REFERENCES bills(id),
    received_on TEXT NOT NULL,
    amount_paise INTEGER NOT NULL,
    tds_paise INTEGER NOT NULL DEFAULT 0,
    method TEXT,
    reference TEXT,
    note TEXT,
    recorded_by TEXT NOT NULL,
    recorded_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_payments_bill ON payments(bill_id)`,
  `CREATE TABLE IF NOT EXISTS followups (
    id TEXT PRIMARY KEY,
    client_id TEXT REFERENCES clients(id),
    project_id TEXT REFERENCES projects(id),
    due_on TEXT NOT NULL,
    text TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    done_at TEXT,
    done_note TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_followups_due ON followups(done_at, due_on)`,
  // Money guards: the database itself refuses to change issued quotes and invoices or payment history.
  `CREATE TRIGGER IF NOT EXISTS no_delete_bills BEFORE DELETE ON bills
    BEGIN SELECT RAISE(ABORT, 'Quotes and invoices are never deleted. Discard or cancel them.'); END`,
  `CREATE TRIGGER IF NOT EXISTS freeze_issued_bills BEFORE UPDATE OF kind, project_id, client_id, number, title, issue_date, valid_until, due_date, currency, tax_mode, tax_rate_bp, subtotal_paise, tax_paise, total_paise, notes, bill_from, bill_to, from_quote_id ON bills
    WHEN OLD.status <> 'draft'
    BEGIN SELECT RAISE(ABORT, 'Issued quotes and invoices are frozen. Cancel it and create a new one.'); END`,
  `CREATE TRIGGER IF NOT EXISTS final_bill_status BEFORE UPDATE OF status ON bills
    WHEN OLD.status IN ('accepted','declined','withdrawn','cancelled','discarded') AND NEW.status <> OLD.status
    BEGIN SELECT RAISE(ABORT, 'This quote or invoice is closed and cannot change status again.'); END`,
  `CREATE TRIGGER IF NOT EXISTS lines_insert_draft_only BEFORE INSERT ON bill_lines
    WHEN (SELECT status FROM bills WHERE id=NEW.bill_id) <> 'draft'
    BEGIN SELECT RAISE(ABORT, 'Lines can only change while the quote or invoice is a draft.'); END`,
  `CREATE TRIGGER IF NOT EXISTS lines_update_draft_only BEFORE UPDATE ON bill_lines
    WHEN (SELECT status FROM bills WHERE id=OLD.bill_id) <> 'draft'
    BEGIN SELECT RAISE(ABORT, 'Lines can only change while the quote or invoice is a draft.'); END`,
  `CREATE TRIGGER IF NOT EXISTS lines_delete_draft_only BEFORE DELETE ON bill_lines
    WHEN (SELECT status FROM bills WHERE id=OLD.bill_id) <> 'draft'
    BEGIN SELECT RAISE(ABORT, 'Lines can only change while the quote or invoice is a draft.'); END`,
  `CREATE TRIGGER IF NOT EXISTS payments_issued_only BEFORE INSERT ON payments
    WHEN (SELECT kind || ':' || status FROM bills WHERE id=NEW.bill_id) <> 'invoice:issued'
    BEGIN SELECT RAISE(ABORT, 'Payments can only be recorded against an issued invoice.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_payments BEFORE DELETE ON payments
    BEGIN SELECT RAISE(ABORT, 'Payments are never deleted. Record a reversal instead.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_update_payments BEFORE UPDATE ON payments
    BEGIN SELECT RAISE(ABORT, 'Payments are never edited. Record a reversal instead.'); END`,
  `CREATE TRIGGER IF NOT EXISTS no_delete_followups BEFORE DELETE ON followups
    BEGIN SELECT RAISE(ABORT, 'Follow-ups are never deleted. Mark them done.'); END`,
  `CREATE TRIGGER IF NOT EXISTS followup_text_fixed BEFORE UPDATE OF text, client_id, project_id, created_by, created_at ON followups
    BEGIN SELECT RAISE(ABORT, 'A follow-up is never rewritten. Mark it done and add a new one.'); END`,
  `CREATE TRIGGER IF NOT EXISTS followup_done_final BEFORE UPDATE ON followups
    WHEN OLD.done_at IS NOT NULL
    BEGIN SELECT RAISE(ABORT, 'A finished follow-up cannot change.'); END`,
  // Each person's own studio layout (furniture, floors, walls, pets). A personal preference, not business history.
  `CREATE TABLE IF NOT EXISTS studio_layouts (
    owner TEXT PRIMARY KEY,
    layout TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
];

/**
 * Columns added after the first release. Each is added only if missing, so existing databases upgrade in place.
 */
export const COLUMN_MIGRATIONS: { table: string; column: string; ddl: string }[] = [
  { table: "projects", column: "estimated_value_paise", ddl: "ALTER TABLE projects ADD COLUMN estimated_value_paise INTEGER" },
  { table: "projects", column: "expected_close", ddl: "ALTER TABLE projects ADD COLUMN expected_close TEXT" },
  { table: "projects", column: "lead_source", ddl: "ALTER TABLE projects ADD COLUMN lead_source TEXT" },
  { table: "clients", column: "billing_name", ddl: "ALTER TABLE clients ADD COLUMN billing_name TEXT" },
  { table: "clients", column: "billing_address", ddl: "ALTER TABLE clients ADD COLUMN billing_address TEXT" },
  { table: "clients", column: "gstin", ddl: "ALTER TABLE clients ADD COLUMN gstin TEXT" },
  { table: "clients", column: "state", ddl: "ALTER TABLE clients ADD COLUMN state TEXT" },
  { table: "clients", column: "phone", ddl: "ALTER TABLE clients ADD COLUMN phone TEXT" },
];
