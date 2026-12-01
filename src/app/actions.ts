"use server";

import { redirect, unstable_rethrow } from "next/navigation";
import { refresh } from "next/cache";
import { createClient, createProject, approveGate, saveUpload, withdrawGate } from "@/lib/workspace";
import { addEntry, supersedeEntry, closeEntry, isEntryType } from "@/lib/register";
import { startDocument, regenerate, saveManualEdit, recheck, approveVersion, rejectVersion } from "@/lib/docs/documents";
import { createTask, replan, approveAndRun, resume, cancel, answerQuestions, decide, approveResult, requestChanges, addNote } from "@/lib/tasks/tasks";
import { briefTitle, parseTarget } from "@/lib/intake";
import { retireLesson, teach } from "@/lib/lessons";
import { pauseEmployee, resumeEmployee } from "@/lib/org-store";
import { clearParameter, setParameter } from "@/lib/parameters";
import { addAgent } from "@/lib/llm/manage";
import { callAgent } from "@/lib/llm/run";
import { dataPath, ensureDir } from "@/lib/paths";
import type { AgentName } from "@/lib/llm/types";
import { updateClient } from "@/lib/workspace";
import { loadWorkflow, moveStage, stageById, tickItem, updateDeal, type MoveKind } from "@/lib/workflow";
import { parseRupees } from "@/lib/billing/money";
import {
  cancelInvoice,
  createDraft,
  discardDraft,
  invoiceFromQuote,
  issueBill,
  recordPayment,
  saveDraft,
  setQuoteOutcome,
  type BillKind,
} from "@/lib/billing/billing";
import { addFollowup, completeFollowup, rescheduleFollowup } from "@/lib/followups";
import { BUSINESS_FIELDS, saveBusinessSettings, type BusinessKey } from "@/lib/business";
import { PROVIDER_IDS, type ProviderId } from "@/lib/llm/catalog";

export type ActionState = { error?: string; ok?: string } | undefined;

const s = (fd: FormData, key: string) => String(fd.get(key) ?? "");

/** Run a mutation, turn thrown errors into a message for the form, but let redirects through. */
async function guard(fn: () => Promise<string | void>): Promise<ActionState> {
  try {
    const ok = await fn();
    refresh();
    return { ok: ok || "Saved." };
  } catch (e) {
    unstable_rethrow(e);
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

// ---------- clients & projects ----------

export async function createClientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id = "";
  const res = await guard(async () => {
    const c = await createClient({ name: s(fd, "name"), contact_name: s(fd, "contact_name"), contact_email: s(fd, "contact_email"), phone: s(fd, "phone"), notes: s(fd, "notes") });
    id = c.id;
  });
  if (res?.error) return res;
  redirect(`/clients/${id}`);
}

export async function createProjectAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id = "";
  const res = await guard(async () => {
    const stage = s(fd, "stage") || "lead";
    if (!stageById(loadWorkflow(), stage) || stage === "lost") throw new Error("Pick a starting stage.");
    const est = s(fd, "estimate").trim();
    const p = await createProject(s(fd, "client_id"), {
      name: s(fd, "name"),
      summary: s(fd, "summary"),
      stage,
      estimatePaise: est ? parseRupees(est, { allowZero: true }) : null,
      source: s(fd, "source"),
    });
    id = p.id;
  });
  if (res?.error) return res;
  redirect(`/projects/${id}`);
}

export async function withdrawGateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await withdrawGate(s(fd, "project_id"), s(fd, "gate"), s(fd, "reason"));
    return `Gate ${s(fd, "gate")} withdrawn. The record and the reason are kept.`;
  });
}

export async function approveGateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await approveGate(s(fd, "project_id"), s(fd, "gate"), s(fd, "approver"), s(fd, "evidence"));
    return `Gate ${s(fd, "gate")} cleared.`;
  });
}

// ---------- register ----------

export async function addEntryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const type = s(fd, "type");
    if (!isEntryType(type)) throw new Error("Pick an entry type.");
    const e = await addEntry(s(fd, "project_id"), {
      type, text: s(fd, "text"), source: s(fd, "source"), consequence: s(fd, "consequence"), owner: s(fd, "owner"), blocks: s(fd, "blocks"),
    });
    return `Added ${e.code}.`;
  });
}

export async function supersedeEntryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const e = await supersedeEntry(s(fd, "project_id"), s(fd, "code"), {
      text: s(fd, "text"), source: s(fd, "source"), consequence: s(fd, "consequence"), owner: s(fd, "owner"), blocks: s(fd, "blocks"),
    });
    return `${s(fd, "code")} superseded by ${e.code}.`;
  });
}

export async function closeEntryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await closeEntry(s(fd, "project_id"), s(fd, "code"), s(fd, "resolution"));
    return `Closed ${s(fd, "code")}.`;
  });
}

// ---------- parameters ----------

export async function setParameterAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await setParameter(s(fd, "project_id"), s(fd, "name"), s(fd, "value"), s(fd, "source"));
    return `Set {${s(fd, "name").trim()}}. Redraft documents that use it.`;
  });
}

export async function clearParameterAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await clearParameter(s(fd, "project_id"), s(fd, "name"), s(fd, "reason"));
    return `Cleared {${s(fd, "name").trim()}}.`;
  });
}

// ---------- files ----------

export async function uploadFileAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const file = fd.get("file");
    if (!(file instanceof File)) throw new Error("Choose a file.");
    const f = await saveUpload(s(fd, "project_id"), file, s(fd, "note"));
    return `Stored ${f.name}.`;
  });
}

// ---------- documents ----------

export async function startDocumentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id = "";
  const res = await guard(async () => {
    id = await startDocument(s(fd, "project_id"), s(fd, "doc_type"), s(fd, "title"), s(fd, "source"), s(fd, "instructions"));
  });
  if (res?.error) return res;
  redirect(`/documents/${id}`);
}

export async function regenerateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await regenerate(s(fd, "document_id"), s(fd, "instructions"), s(fd, "source") || null);
    return "Drafting a new version.";
  });
}

export async function saveEditAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await saveManualEdit(s(fd, "document_id"), s(fd, "content"), s(fd, "note"));
    return "Saved as a new version. Checking it now.";
  });
}

export async function recheckAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await recheck(s(fd, "version_id"));
    return "Checking.";
  });
}

export async function approveVersionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const raw = s(fd, "kind");
    const kind = raw === "override" ? "override" : raw === "discussion" ? "discussion" : "client_ready";
    await approveVersion(s(fd, "version_id"), kind, s(fd, "approver"), s(fd, "note"));
    return "Approved.";
  });
}

export async function rejectVersionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await rejectVersion(s(fd, "version_id"), s(fd, "reason"));
    return "Rejected.";
  });
}

// ---------- tasks ----------

export async function createTaskAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id = "";
  const res = await guard(async () => {
    id = await createTask(s(fd, "project_id"), s(fd, "title"), s(fd, "instruction"));
  });
  if (res?.error) return res;
  redirect(`/tasks/${id}`);
}

export async function replanAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await replan(s(fd, "task_id"), s(fd, "instruction"));
    return "Planning again.";
  });
}

export async function approvePlanAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await approveAndRun(s(fd, "task_id"));
    return "Running.";
  });
}

export async function resumeTaskAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await resume(s(fd, "task_id"));
    return "Resuming.";
  });
}

export async function answerQuestionsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await answerQuestions(s(fd, "task_id"), s(fd, "answers"));
    return "Sent to the manager. It is planning again with your answers.";
  });
}

export async function decideAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const d = s(fd, "decision");
    if (d !== "accept" && d !== "rework" && d !== "cancel") throw new Error("Pick a decision.");
    await decide(s(fd, "task_id"), d, s(fd, "note"));
    return d === "accept" ? "Accepted. The team carries on." : d === "rework" ? "Sent back with your guidance." : "Cancelled.";
  });
}

export async function approveResultAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await approveResult(s(fd, "task_id"), s(fd, "note"));
    return "Approved.";
  });
}

export async function requestChangesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requestChanges(s(fd, "task_id"), s(fd, "note"));
    return "Sent to the manager. It is planning the changes.";
  });
}

export async function pauseEmployeeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    if (s(fd, "action") === "resume") await resumeEmployee(s(fd, "employee"), s(fd, "reason"));
    else await pauseEmployee(s(fd, "employee"), s(fd, "reason"));
    return "Saved.";
  });
}

export async function cancelTaskAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await cancel(s(fd, "task_id"));
    return "Stopped. Nothing else runs on this task.";
  });
}

// ---------- settings ----------

export async function addAgentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const provider = s(fd, "provider");
    if (!(PROVIDER_IDS as string[]).includes(provider)) throw new Error("Pick a provider.");
    addAgent({
      name: s(fd, "name"),
      label: s(fd, "label"),
      description: s(fd, "description"),
      provider: provider as ProviderId,
      model: s(fd, "model"),
      prompt: s(fd, "prompt"),
      tools: s(fd, "tools"),
    });
    return `Added ${s(fd, "label") || s(fd, "name")}. It now appears on the Agent Floor and the orchestrator can assign it work.`;
  });
}

export async function testAgentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const agent = s(fd, "agent") as AgentName;
    const res = await callAgent(agent, "Connection test. Reply with exactly: OK", {
      logDir: dataPath("system", "agent-tests"),
      cwd: ensureDir(dataPath("system")),
      startedBy: "ceo",
      test: true,
    });
    return { ok: `${agent} replied via ${res.provider}${res.model ? ` (${res.model})` : ""}: ${res.text.trim().slice(0, 80)}` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

// ---------- clients: contact and billing details ----------

export async function updateClientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await updateClient(s(fd, "client_id"), {
      contact_name: s(fd, "contact_name"),
      contact_email: s(fd, "contact_email"),
      phone: s(fd, "phone"),
      billing_name: s(fd, "billing_name"),
      billing_address: s(fd, "billing_address"),
      gstin: s(fd, "gstin"),
      state: s(fd, "state"),
      notes: s(fd, "notes"),
    });
    return "Client details saved.";
  });
}

// ---------- project workflow ----------

export async function moveStageAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const kind = s(fd, "kind") as MoveKind;
    if (!["start", "advance", "skip", "back", "lost", "reopen", "change"].includes(kind)) throw new Error("Unknown move.");
    const to = kind === "lost" ? "lost" : kind === "change" ? "change" : s(fd, "to");
    await moveStage(s(fd, "project_id"), to, kind, s(fd, "note"));
    const name = stageById(loadWorkflow(), to)?.name ?? to;
    return kind === "lost" ? "Marked as lost." : kind === "change" ? "Reopened for a change or fix." : `Moved to ${name}.`;
  });
}

export async function tickItemAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const done = s(fd, "done") === "1";
    await tickItem(s(fd, "project_id"), s(fd, "stage"), s(fd, "item"), done, s(fd, "note"));
    return done ? "Ticked." : "Unticked.";
  });
}

export async function updateDealAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const est = s(fd, "estimate").trim();
    await updateDeal(s(fd, "project_id"), {
      estimate: est ? parseRupees(est, { allowZero: true }) : null,
      expectedClose: s(fd, "expected_close"),
      source: s(fd, "source"),
    });
    return "Deal details saved.";
  });
}

// ---------- quotes and invoices ----------

export async function createBillAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id = "";
  const res = await guard(async () => {
    const kind = s(fd, "kind") as BillKind;
    if (kind !== "quote" && kind !== "invoice") throw new Error("Choose quote or invoice.");
    if (!s(fd, "project_id")) throw new Error("Choose a project.");
    id = await createDraft(kind, s(fd, "project_id"), s(fd, "title"));
  });
  if (res?.error) return res;
  redirect(`/billing/${id}`);
}

export async function saveDraftAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const desc = fd.getAll("line_description").map(String);
    const sac = fd.getAll("line_sac").map(String);
    const qty = fd.getAll("line_qty").map(String);
    const rate = fd.getAll("line_rate").map(String);
    await saveDraft(s(fd, "bill_id"), {
      title: s(fd, "title"),
      validUntil: s(fd, "valid_until"),
      dueDate: s(fd, "due_date"),
      taxMode: s(fd, "tax_mode"),
      taxRate: s(fd, "tax_rate"),
      notes: s(fd, "notes"),
      lines: desc.map((d, i) => ({ description: d, sac: sac[i] ?? "", qty: qty[i] ?? "", rate: rate[i] ?? "" })),
    });
    return "Draft saved. Totals worked out by the app.";
  });
}

export async function issueBillAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => `Issued as ${await issueBill(s(fd, "bill_id"))}. It is now frozen.`);
}

export async function quoteOutcomeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const outcome = s(fd, "outcome") as "accepted" | "declined" | "withdrawn";
    if (!["accepted", "declined", "withdrawn"].includes(outcome)) throw new Error("Choose an outcome.");
    await setQuoteOutcome(s(fd, "bill_id"), outcome, s(fd, "note"));
    return `Quote marked ${outcome}.`;
  });
}

export async function invoiceFromQuoteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id = "";
  const res = await guard(async () => {
    id = await invoiceFromQuote(s(fd, "bill_id"));
  });
  if (res?.error) return res;
  redirect(`/billing/${id}`);
}

export async function discardDraftAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await discardDraft(s(fd, "bill_id"));
    return "Draft discarded. It stays in the history.";
  });
}

export async function cancelInvoiceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await cancelInvoice(s(fd, "bill_id"), s(fd, "reason"));
    return "Invoice cancelled. Its number stays used, so there are no gaps.";
  });
}

export async function recordPaymentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const reversal = s(fd, "reversal") === "1";
    await recordPayment(s(fd, "bill_id"), {
      receivedOn: s(fd, "received_on"),
      amount: s(fd, "amount"),
      tds: s(fd, "tds"),
      method: s(fd, "method"),
      reference: s(fd, "reference"),
      note: s(fd, "note"),
      reversal,
    });
    return reversal ? "Reversal recorded." : "Payment recorded.";
  });
}

// ---------- follow-ups ----------

export async function addFollowupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const target = s(fd, "target");
    const [kind, id] = target.includes(":") ? target.split(":") : ["", ""];
    await addFollowup({
      projectId: s(fd, "project_id") || (kind === "project" ? id : undefined),
      clientId: s(fd, "client_id") || (kind === "client" ? id : undefined),
      dueOn: s(fd, "due_on"),
      text: s(fd, "text"),
    });
    return "Follow-up added.";
  });
}

export async function completeFollowupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await completeFollowup(s(fd, "followup_id"), s(fd, "note"));
    return "Done.";
  });
}

export async function rescheduleFollowupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await rescheduleFollowup(s(fd, "followup_id"), s(fd, "due_on"));
    return "Moved.";
  });
}

// ---------- business details ----------

export async function saveBusinessAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const values: Partial<Record<BusinessKey, string>> = {};
    for (const f of BUSINESS_FIELDS) if (fd.has(f.key)) values[f.key] = s(fd, f.key);
    const n = await saveBusinessSettings(values);
    return n ? `Saved ${n} change${n === 1 ? "" : "s"}.` : "Nothing changed.";
  });
}

// ---------- tell the office (one box, typed or spoken) ----------

/**
 * New client or project: create them, save your words as the project's first file, and give the COO the brief.
 * Existing project: a new task. Running task: a note that every later step and review must follow.
 */
export async function officeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let go = "";
  const res = await guard(async () => {
    const text = s(fd, "text");
    if (text.length < 10) throw new Error("Say a little more about what you need.");
    const target = parseTarget(s(fd, "target"));
    if (!target) throw new Error("Pick what this is for.");
    if (target.kind === "task") {
      await addNote(target.id, text);
      go = `/tasks/${target.id}`;
      return;
    }
    const title = s(fd, "title") || briefTitle(text);
    let projectId = target.kind === "project" ? target.id : "";
    if (target.kind === "new") {
      const projectName = s(fd, "project_name");
      if (!projectName) throw new Error("Give the new project a name.");
      let clientId = s(fd, "client_id");
      if (!clientId || clientId === "new") {
        const name = s(fd, "client_name");
        if (!name) throw new Error("Give the new client a name, or pick an existing client.");
        clientId = (await createClient({ name })).id;
      }
      const project = await createProject(clientId, { name: projectName, source: "Told to the office" });
      projectId = project.id;
      // Your own words become the project's first file, so every agent reads the same brief.
      await saveUpload(projectId, new File([text], `brief-${new Date().toISOString().slice(0, 10)}.md`, { type: "text/markdown" }), "Brief from Pratham (Tell the office)");
    }
    go = `/tasks/${await createTask(projectId, title, text)}`;
  });
  if (res?.error) return res;
  redirect(go);
}

export async function addNoteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await addNote(s(fd, "task_id"), s(fd, "text"));
    return "Noted. Every step and review from now on will follow it.";
  });
}

export async function teachAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await teach(s(fd, "employee"), s(fd, "text"), s(fd, "task_id") || null);
    return "Learned. This employee will follow it on every job from now on.";
  });
}

export async function retireLessonAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const id = Number(s(fd, "lesson"));
    if (!Number.isInteger(id) || id < 1) throw new Error("Lesson not found.");
    await retireLesson(id);
    return "Retired. It no longer goes into the prompt.";
  });
}
