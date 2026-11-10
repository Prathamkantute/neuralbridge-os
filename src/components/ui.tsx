import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Children, isValidElement, type ReactNode } from "react";

const TONES: Record<string, string> = {
  ok: "bg-ok-bg text-ok",
  warn: "bg-warn-bg text-warn",
  bad: "bg-bad-bg text-bad",
  info: "bg-paper-2 text-ink-2",
  blue: "bg-info-bg text-info",
  ink: "bg-ink text-paper",
  terra: "bg-terra text-white",
};

export type Tone = keyof typeof TONES;

export function Badge({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`chip ${TONES[tone]}`}>{children}</span>;
}

const STATUS_TONE: Record<string, keyof typeof TONES> = {
  approved: "ok",
  done: "ok",
  active: "ok",
  checked: "info",
  draft: "info",
  awaiting_approval: "warn",
  needs_answers: "warn",
  needs_you: "warn",
  ready_for_you: "blue",
  reviewing: "warn",
  escalated: "bad",
  paused: "bad",
  "not active yet": "info",
  generating: "warn",
  checking: "warn",
  planning: "warn",
  running: "warn",
  pending: "info",
  superseded: "info",
  closed: "info",
  failed: "bad",
  plan_failed: "bad",
  rejected: "bad",
  interrupted: "bad",
  cancelled: "info",
  // quotes and invoices
  sent: "blue",
  issued: "blue",
  unpaid: "blue",
  part_paid: "warn",
  paid: "ok",
  overpaid: "bad",
  overdue: "bad",
  expired: "bad",
  accepted: "ok",
  declined: "info",
  withdrawn: "info",
  discarded: "info",
};

const STATUS_LABEL: Record<string, string> = {
  part_paid: "part paid",
  awaiting_approval: "waiting for you",
  needs_answers: "questions for you",
  needs_you: "needs your decision",
  ready_for_you: "ready for your test",
  escalated: "sent to you",
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={STATUS_TONE[status] ?? "info"}>{STATUS_LABEL[status] ?? status.replace(/_/g, " ")}</Badge>;
}

export function PageTitle({ kicker, title, sub, children }: { kicker?: ReactNode; title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {kicker && <div className="mb-1 truncate text-xs font-medium text-ink-3">{kicker}</div>}
        <h1 className="text-2xl font-semibold tracking-tight md:text-[28px]">{title}</h1>
        {sub && <p className="mt-1 max-w-3xl text-sm text-ink-2">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-ink-3">{children}</p>;
}

/** Card with a title row and optional actions on the right. */
export function Card({ title, sub, action, children, className = "" }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title && <h2 className="card-title">{title}</h2>}
            {sub && <p className="card-sub mt-0.5">{sub}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, sub, tone, href }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "bad" | "warn" | "ok"; href?: string }) {
  const color = tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : tone === "ok" ? "text-ok" : "";
  const body = (
    <>
      <div className="kpi-label">{label}</div>
      <div className={`kpi-value ${color}`}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-ink-3">{sub}</div>}
    </>
  );
  return href ? <Link href={href} className="kpi block hover:border-ink-3">{body}</Link> : <div className="kpi">{body}</div>;
}

/** Small key/value list used in side panels. */
export function Facts({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line text-sm">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex items-start justify-between gap-4 py-2">
          <dt className="text-ink-3">{k}</dt>
          <dd className="min-w-0 text-right font-medium break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function formatDay(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function Tabs({ items, active }: { items: { href: string; label: string; key: string; count?: number }[]; active: string }) {
  return (
    <nav className="no-print -mx-4 mb-6 overflow-x-auto border-b border-line px-4 lg:mx-0 lg:px-0">
      <div className="flex min-w-max gap-1">
        {items.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap ${t.key === active ? "border-terra text-ink" : "border-transparent text-ink-3 hover:text-ink"}`}
          >
            {t.label}
            {t.count ? <span className="rounded-full bg-paper-2 px-1.5 text-[10px] font-bold text-ink-2">{t.count}</span> : null}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Highlight register citations and [TO CONFIRM] markers inside rendered text. */
function decorate(node: ReactNode): ReactNode {
  if (typeof node === "string") {
    const parts = node.split(/(\[(?:CF|OBS|AS|OD|DEP|RISK)-\d{2,}\]|\[SRC\]|\[TO CONFIRM[^\]]*\]|\{[a-z][a-z0-9_]*\})/g);
    if (parts.length === 1) return node;
    return parts.map((p, i) => {
      if (/^\[TO CONFIRM/i.test(p) || /^\{[a-z]/.test(p)) return <mark key={i} className="confirm">{p}</mark>;
      if (/^\[(CF|OBS|AS|OD|DEP|RISK)-\d+\]$|^\[SRC\]$/.test(p)) return <span key={i} className="cite">{p}</span>;
      return p;
    });
  }
  return node;
}

function withDecor({ children }: { children?: ReactNode }) {
  return Children.map(children, (c) => (isValidElement(c) ? c : decorate(c)));
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="doc">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: (p) => <p>{withDecor(p)}</p>,
          li: (p) => <li>{withDecor(p)}</li>,
          td: (p) => <td>{withDecor(p)}</td>,
          // Never render raw HTML or follow script links from model output.
          a: ({ href, children }) => (
            <a href={href && /^https?:\/\//.test(href) ? href : undefined} target="_blank" rel="noreferrer noopener" className="text-terra underline">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
