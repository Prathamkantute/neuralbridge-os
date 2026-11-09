"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-render the page from the server every few seconds while background work is running. */
export function AutoRefresh({ active, seconds = 3, label }: { active: boolean; seconds?: number; label?: string }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [active, seconds, router]);
  if (!active) return null;
  return (
    <div className="no-print flex items-center gap-2 rounded-md bg-butter/30 px-3 py-2 text-sm text-ink-2">
      <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-terra" />
      {label ?? "Working in the background. This page updates by itself."}
    </div>
  );
}
