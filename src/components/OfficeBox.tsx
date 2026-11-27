"use client";

import { useRef, useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { VoiceButton } from "@/components/hq/Extras";
import { officeAction } from "@/app/actions";
import type { OfficeTargets } from "@/lib/intake";

/** One box for everything you want the office to do. Type or speak; check the words; send. */
export function OfficeBox({ targets, compact = false }: { targets: OfficeTargets; compact?: boolean }) {
  const text = useRef<HTMLTextAreaElement>(null);
  const [target, setTarget] = useState("new");
  const [client, setClient] = useState("new");
  const isNew = target === "new";
  const isNote = target.startsWith("task:");
  return (
    <ActionForm action={officeAction} submit={isNote ? "Send the note" : "Send to the office"} variant="terra" pending="Sending...">
      <textarea
        ref={text}
        name="text"
        required
        rows={compact ? 3 : 6}
        className="field"
        placeholder={isNote ? "A change or an idea: the team follows it from the next step on" : "What do you need? A new client, a new project, a document, an app... say it in your own words"}
      />
      <div className="flex flex-wrap items-center gap-2">
        <VoiceButton target={text} />
        <label className="sr-only" htmlFor="office-target">What is this for?</label>
        <select id="office-target" name="target" className="field !w-auto min-w-0 max-w-full flex-1" value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="new">New client or new project</option>
          {targets.projects.length > 0 && (
            <optgroup label="Work for a project">
              {targets.projects.map((p) => <option key={p.id} value={`project:${p.id}`}>{p.client} · {p.name}</option>)}
            </optgroup>
          )}
          {targets.tasks.length > 0 && (
            <optgroup label="Note to a task in progress">
              {targets.tasks.map((t) => <option key={t.id} value={`task:${t.id}`}>{t.project} · {t.title}</option>)}
            </optgroup>
          )}
        </select>
      </div>
      {isNew && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select name="client_id" className="field" value={client} onChange={(e) => setClient(e.target.value)} aria-label="Client">
            <option value="new">New client</option>
            {targets.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {client === "new" && <input name="client_name" className="field" placeholder="New client's name" required />}
          <input name="project_name" className="field" placeholder="Project name" required />
        </div>
      )}
      <p className="text-xs text-ink-3">
        {isNote
          ? "Your note is added to the task. The plan, every next step and every review must follow it."
          : "The COO plans the work, asks you what it is missing, and the team gets going. Money, contracts and anything for the client still come to you."}
      </p>
    </ActionForm>
  );
}
