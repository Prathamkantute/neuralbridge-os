"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";

export type ShellCounts = { followups: number; approvals: number; overdue: number };

const PATHS: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  funnel: "M3 4h18l-7 8v6l-4 2v-8z",
  users: "M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-1a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  folder: "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  file: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5",
  bell: "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  rupee: "M6 3h12M6 8h12M6 13l8.5 8M6 13h3a5 5 0 0 0 0-10",
  bot: "M12 8V4M8 4h8M5 8h14a1 1 0 0 1 1 1v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a1 1 0 0 1 1-1zM9 13h.01M15 13h.01M9 17h6",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
  menu: "M3 6h18M3 12h18M3 18h18",
  plus: "M12 5v14M5 12h14",
  mic: "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3",
  close: "M18 6 6 18M6 6l12 12",
};

export function Icon({ name, className = "h-4 w-4" }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

type NavItem = { href: string; label: string; icon: keyof typeof PATHS; count?: keyof ShellCounts };

const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "",
    items: [
      { href: "/", label: "Dashboard", icon: "home", count: "approvals" },
      { href: "/office", label: "Tell the office", icon: "mic" },
    ],
  },
  {
    group: "Sales",
    items: [
      { href: "/pipeline", label: "Pipeline", icon: "funnel" },
      { href: "/clients", label: "Clients", icon: "users" },
    ],
  },
  {
    group: "Delivery",
    items: [
      { href: "/projects", label: "Projects", icon: "folder" },
      { href: "/documents", label: "Documents", icon: "file" },
      { href: "/followups", label: "Follow-ups", icon: "bell", count: "followups" },
    ],
  },
  { group: "Money", items: [{ href: "/billing", label: "Quotes & invoices", icon: "rupee", count: "overdue" }] },
  {
    group: "Agents",
    items: [
      { href: "/floor", label: "Agent Floor", icon: "bot" },
      { href: "/company", label: "Company", icon: "users" },
      { href: "/settings", label: "Settings", icon: "gear" },
    ],
  },
];

function isActive(path: string, href: string): boolean {
  if (href === "/") return path === "/";
  if (href === "/projects") return path.startsWith("/projects") || path.startsWith("/tasks");
  if (href === "/billing") return path.startsWith("/billing");
  return path === href || path.startsWith(href + "/");
}

function Sidebar({ counts, operator, onNavigate }: { counts: ShellCounts; operator: string; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <div className="flex h-full flex-col bg-side px-3 py-4 text-white">
      <Link href="/" onClick={onNavigate} className="mb-6 block px-2 pt-1" aria-label="NeuralBridge OS, dashboard">
        <Image src="/brand/neuralbridge-logo-white.svg" alt="NeuralBridge" width={168} height={42} className="h-[34px] w-auto" priority unoptimized />
        <span className="mt-1.5 block pl-[1px] text-[10px] font-semibold tracking-[0.22em] text-side-3 uppercase">Operating system</span>
      </Link>
      <nav className="flex-1 space-y-5 overflow-y-auto">
        {NAV.map((g) => (
          <div key={g.group || "main"}>
            {g.group && <div className="mb-1 px-3 text-[10px] font-semibold tracking-[0.14em] text-side-3/70 uppercase">{g.group}</div>}
            <div className="space-y-0.5">
              {g.items.map((it) => {
                const n = it.count ? counts[it.count] : 0;
                return (
                  <Link key={it.href} href={it.href} onClick={onNavigate} className="navlink" data-active={isActive(path, it.href)}>
                    <Icon name={it.icon} />
                    {it.label}
                    {n > 0 && <span className="navcount">{n}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="mt-4 border-t border-side-2 px-3 pt-3 text-xs text-side-3">
        Signed in as <span className="font-semibold text-white">{operator}</span>
        <div className="mt-0.5">Runs on this laptop</div>
      </div>
    </div>
  );
}

const NEW_ITEMS = [
  { href: "/clients/new", label: "Client" },
  { href: "/projects/new", label: "Project or lead" },
  { href: "/billing/new?kind=quote", label: "Quote" },
  { href: "/billing/new?kind=invoice", label: "Invoice" },
  { href: "/followups#add", label: "Follow-up" },
];

export function AppShell({ children, counts, operator, mock }: { children: ReactNode; counts: ShellCounts; operator: string; mock: boolean }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const newMenu = useRef<HTMLDetailsElement>(null);

  const closeNew = () => {
    if (newMenu.current) newMenu.current.open = false;
  };

  // Print pages get the bare page, no app chrome.
  if (path.endsWith("/print")) return <>{children}</>;

  return (
    <>
      <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-60 lg:block">
        <Sidebar counts={counts} operator={operator} />
      </aside>
      {/* Phone and tablet drawer */}
      <div className="no-print lg:hidden">
        <div className="drawer-backdrop fixed inset-0 z-40 bg-ink/40" data-open={open} onClick={() => setOpen(false)} aria-hidden />
        <aside className="drawer-panel fixed inset-y-0 left-0 z-50 w-64" data-open={open} aria-hidden={!open}>
          <Sidebar counts={counts} operator={operator} onNavigate={() => setOpen(false)} />
          <button type="button" onClick={() => setOpen(false)} className="absolute top-4 right-3 rounded p-1 text-side-3 hover:text-white" aria-label="Close menu">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </aside>
      </div>
      <div className="lg:pl-60">
        <header className="no-print sticky top-0 z-30 border-b border-line bg-paper">
          {mock && (
            <div className="bg-bad px-4 py-1.5 text-center text-xs font-semibold text-white">
              MOCK MODE: no real AI model is being called. Every agent output is fake. Remove NB_MOCK_LLM from .env.local for real work.
            </div>
          )}
          <div className="mx-auto flex h-14 max-w-[1320px] items-center gap-2 px-4 lg:px-8">
            <button type="button" onClick={() => setOpen(true)} className="-ml-1 rounded-lg p-2 text-ink-2 hover:bg-paper-2 lg:hidden" aria-label="Open menu">
              <Icon name="menu" className="h-5 w-5" />
            </button>
            <Link href="/" className="shrink-0 lg:hidden" aria-label="Dashboard">
              <Image src="/brand/neuralbridge-mark.svg" alt="NeuralBridge" width={28} height={29} className="h-7 w-auto" unoptimized />
            </Link>
            <form action="/search" className="relative min-w-0 flex-1 md:max-w-md">
              <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-3" />
              <input name="q" type="search" placeholder="Search clients, projects, documents, invoices..." className="field h-9 bg-white pl-9" aria-label="Search" />
            </form>
            <details ref={newMenu} className="relative ml-auto">
              <summary className="btn btn-sm h-9 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <Icon name="plus" className="h-4 w-4" />
                <span className="hidden sm:inline">New</span>
              </summary>
              <div className="absolute right-0 z-40 mt-2 w-48 rounded-xl border border-line bg-white p-1 text-sm">
                {NEW_ITEMS.map((n) => (
                  <Link key={n.href} href={n.href} onClick={closeNew} className="block rounded-lg px-3 py-2 hover:bg-paper">{n.label}</Link>
                ))}
              </div>
            </details>
          </div>
        </header>
        <main className="mx-auto max-w-[1320px] px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </>
  );
}
