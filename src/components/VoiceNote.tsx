"use client";

import { useRef } from "react";
import { VoiceButton } from "@/components/hq/Extras";

/** A text box you can type in or speak into (the words appear in the box so you can check them before sending). */
export function VoiceNote({ name, placeholder, rows = 3 }: { name: string; placeholder?: string; rows?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="space-y-2">
      <textarea ref={ref} name={name} rows={rows} required className="field" placeholder={placeholder} />
      <VoiceButton target={ref} />
    </div>
  );
}
