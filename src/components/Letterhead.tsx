import fs from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { CONFIG_DIR } from "@/lib/paths";

export type Company = { name: string; owner?: string; location?: string; email?: string; phone?: string; website?: string };

export function readCompany(): Company {
  return JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, "company.json"), "utf8"));
}

/** NeuralBridge letterhead used on every printed document, quote and invoice. */
export function Letterhead({ company, right }: { company: Company; right?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-start justify-between gap-4 border-b-2 border-ink pb-4 sm:flex-nowrap sm:gap-6 print:flex-nowrap">
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element -- print pages need the plain SVG, sized by CSS */}
        <img src="/brand/neuralbridge-logo.svg" alt={company.name} className="h-11 w-auto print:h-10" />
        <div className="mt-2 text-[11px] text-ink-3">
          {[company.email, company.phone, company.website].filter(Boolean).join("  ·  ")}
        </div>
      </div>
      {right && <div className="text-right text-xs text-ink-2">{right}</div>}
    </header>
  );
}

export function Watermark({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center">
      <span className="rotate-[-30deg] font-serif text-[88px] font-bold whitespace-nowrap text-bad/10 select-none">{text}</span>
    </div>
  );
}
