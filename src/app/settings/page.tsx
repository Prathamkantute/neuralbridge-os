import type { Metadata } from "next";
import { loadAgentsFile, agentBlocker, isMockMode } from "@/lib/llm/config";
import { PROVIDERS, PROVIDER_IDS, ollamaBase } from "@/lib/llm/catalog";
import type { AgentConfig } from "@/lib/llm/types";
import { BUSINESS_FIELDS, getBusinessSettings } from "@/lib/business";
import { ActionForm } from "@/components/ActionForm";
import { Badge, Card, PageTitle } from "@/components/ui";
import { DATA_DIR, CONFIG_DIR } from "@/lib/paths";
import { currentBudget } from "@/lib/budget";
import { notifyConfigured } from "@/lib/notify";
import { addAgentAction, saveBusinessAction, testAgentAction } from "@/app/actions";

export const metadata: Metadata = { title: "Settings" };

/** Models installed in Ollama on this laptop, so you copy an exact name instead of guessing one. */
async function ollamaModels(): Promise<{ ok: boolean; models: string[]; error?: string }> {
  try {
    const res = await fetch(`${ollamaBase(process.env as Record<string, string | undefined>)}/models`, { signal: AbortSignal.timeout(1500), cache: "no-store" });
    if (!res.ok) return { ok: false, models: [], error: `Ollama answered ${res.status}` };
    const body = (await res.json()) as { data?: { id: string }[] };
    return { ok: true, models: (body.data ?? []).map((m) => m.id).sort() };
  } catch {
    return { ok: false, models: [], error: "Ollama is not running on this laptop (or not installed)." };
  }
}

export default async function SettingsPage() {
  let error: string | null = null;
  let agents: [string, AgentConfig][] = [];
  let pricedModels: string[] = [];
  try {
    const file = loadAgentsFile();
    agents = Object.entries(file.agents) as [string, AgentConfig][];
    pricedModels = Object.keys(file.pricing_usd_per_million_tokens);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const env = process.env as Record<string, string | undefined>;
  const biz = await getBusinessSettings();
  const ollama = await ollamaModels();
  let budget: Awaited<ReturnType<typeof currentBudget>> | null = null;
  let budgetError: string | null = null;
  try {
    budget = await currentBudget(null);
  } catch (e) {
    budgetError = e instanceof Error ? e.message : String(e);
  }

  return (
    <>
      <PageTitle title="Settings" sub="Your business details for invoices, the AI providers, and which model runs each agent." />
      {error && <p className="mb-6 rounded-lg bg-bad-bg px-4 py-3 text-sm text-bad">{error}</p>}
      {isMockMode() && <p className="mb-6 rounded-lg bg-bad-bg px-4 py-3 text-sm font-semibold text-bad">NB_MOCK_LLM=1: every agent returns fake output.</p>}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title="AI providers" sub="Each job goes to the provider best at it. A provider that may train on what you send is blocked for client work until you confirm otherwise, because every agent sees client information.">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Provider</th><th>Good for</th><th>Key</th><th>Client information</th></tr></thead>
                <tbody>
                  {PROVIDER_IDS.map((id) => {
                    const p = PROVIDERS[id];
                    const privacy = p.privacy(env);
                    const keySet = p.keyEnv ? Boolean(env[p.keyEnv]) : true;
                    return (
                      <tr key={id}>
                        <td className="min-w-[150px]">
                          <a href={p.site} target="_blank" rel="noreferrer" className="font-medium hover:text-terra">{p.label}</a>
                          <div className="font-mono text-[10px] text-ink-3">{id}</div>
                        </td>
                        <td className="min-w-[180px] text-xs text-ink-2">{p.goodFor}</td>
                        <td className="whitespace-nowrap">
                          {p.keyEnv ? (keySet ? <Badge tone="ok">set</Badge> : <Badge>not set</Badge>) : <Badge tone="ok">no key needed</Badge>}
                          {p.keyEnv && <div className="mt-0.5 font-mono text-[10px] text-ink-3">{p.keyEnv}</div>}
                        </td>
                        <td className="min-w-[220px] text-xs">
                          {privacy.ok ? <Badge tone="ok">allowed</Badge> : <Badge tone="bad">blocked</Badge>}
                          <div className="mt-1 text-ink-2">{privacy.note}</div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-ink-3">Keys and flags go in <code>.env.local</code> in the app folder. Restart the app after changing it.</p>
          </Card>

          <Card title="Agents" sub={<>Which model runs each agent: <code>{CONFIG_DIR}/agents.json</code>. Prompts are in <code>config/prompts/</code>. Changes apply on the next run.</>}>
            <div className="grid gap-3 md:grid-cols-2">
              {agents.map(([name, a]) => {
                const blocker = agentBlocker(a);
                return (
                  <div key={name} className="flex flex-col rounded-lg border border-line p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold">{a.label || name} <span className="font-mono text-[10px] font-normal text-ink-3">{name}</span></div>
                      {blocker ? <Badge tone="bad">Cannot run</Badge> : <Badge tone="ok">Ready</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-ink-2">{a.description}</p>
                    <p className="mt-1.5 text-[11px] text-ink-3">
                      {PROVIDERS[a.provider]?.label ?? a.provider} · <span className="font-mono">{a.model ?? (a.provider === "claude-cli" ? "Claude Code default" : "model not set")}</span>
                    </p>
                    {blocker && <p className="mt-1 text-xs text-bad">{blocker}</p>}
                    <div className="mt-auto pt-2">
                      <ActionForm action={testAgentAction} submit="Test" pending="Testing..." variant="ghost">
                        <input type="hidden" name="agent" value={name} />
                      </ActionForm>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <section id="business" className="card scroll-mt-20">
            <h2 className="card-title">Business details for quotes and invoices</h2>
            <p className="card-sub mt-0.5 mb-4">Stored in your data folder, never in git, because it can hold bank details. Every change is kept. Issued invoices keep the details they were issued with.</p>
            <ActionForm action={saveBusinessAction} submit="Save business details" className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2">
                {BUSINESS_FIELDS.map((f) => (
                  <div key={f.key} className={"multiline" in f && f.multiline ? "md:col-span-2" : ""}>
                    <label className="label" htmlFor={f.key}>{f.label}{f.required ? " *" : ""}</label>
                    {"multiline" in f && f.multiline ? (
                      <textarea id={f.key} name={f.key} rows={3} defaultValue={biz[f.key] ?? ""} placeholder={f.hint} className="field" />
                    ) : (
                      <input id={f.key} name={f.key} defaultValue={biz[f.key] ?? ""} placeholder={f.hint} className="field" />
                    )}
                  </div>
                ))}
              </div>
            </ActionForm>
          </section>
        </div>

        <div className="space-y-6">
          <Card title="Ollama on this laptop" sub="Free, private models. Install Ollama, run: ollama pull <model>, then put the exact name below into config/agents.json for local_helper.">
            {ollama.ok ? (
              ollama.models.length ? (
                <ul className="space-y-1">
                  {ollama.models.map((m) => <li key={m} className="rounded bg-paper px-2 py-1 font-mono text-xs">{m}</li>)}
                </ul>
              ) : (
                <p className="text-sm text-ink-2">Ollama is running but has no models yet.</p>
              )
            ) : (
              <p className="text-sm text-ink-2">{ollama.error}</p>
            )}
          </Card>

          <Card title="Add an agent" sub="A new specialist, such as a Tally specialist or a legal reviewer. It gets a desk in the studio, the orchestrator can give it steps, and it follows the same accuracy rules.">
            <ActionForm action={addAgentAction} submit="Add agent" pending="Adding..." resetOnOk>
              <input name="name" required className="field font-mono text-xs" placeholder="name, e.g. tally_specialist" />
              <input name="label" className="field" placeholder="Display name, e.g. Tally specialist" />
              <textarea name="description" required rows={2} className="field" placeholder="What it does and when to use it (the orchestrator reads this)" />
              <div className="grid grid-cols-2 gap-2">
                <select name="provider" className="field" defaultValue="anthropic">
                  {PROVIDER_IDS.map((id) => <option key={id} value={id}>{PROVIDERS[id].label}</option>)}
                </select>
                <input name="model" className="field font-mono text-xs" placeholder="exact model id" />
              </div>
              <input name="tools" className="field font-mono text-xs" placeholder="Claude Code tools, e.g. Read, WebSearch" />
              <textarea name="prompt" required rows={5} className="field" placeholder="Instructions for this agent. The shared accuracy rules are added automatically." />
            </ActionForm>
          </Card>

          <Card title="Costs">
            <p className="text-sm text-ink-2">
              {pricedModels.length
                ? `Prices set for: ${pricedModels.join(", ")}.`
                : "No prices set. Runs show tokens only. Add prices from each provider's price page to pricing_usd_per_million_tokens in agents.json."}
            </p>
            <p className="mt-2 text-xs text-ink-3">Claude Code runs report their own estimate.</p>
            <p className="mt-3 text-sm text-ink-2">
              Spent today (India time): <b>${budget ? budget.today.usd.toFixed(2) : "?"}</b>
              {budget && budget.today.unpriced > 0 ? ` plus ${budget.today.unpriced} run(s) with no known price` : ""}.
            </p>
            <p className="mt-1 text-sm text-ink-2">
              Limits (<code className="text-xs">config/budget.json</code>):{" "}
              {budgetError ? <span className="text-bad">{budgetError}</span> : budget && (budget.caps.dailyUsd != null || budget.caps.perTaskUsd != null)
                ? `$${budget.caps.dailyUsd ?? "no limit"} a day, $${budget.caps.perTaskUsd ?? "no limit"} a task.`
                : <span className="text-warn">none set. Agents can spend without a limit. Set daily_usd and per_task_usd.</span>}
            </p>
            {budget?.block && <p className="mt-1 text-sm font-semibold text-bad">Agents are stopped: {budget.block}</p>}
          </Card>

          <Card title="Phone alerts">
            <p className="text-sm text-ink-2">
              {notifyConfigured()
                ? "On. You get a Telegram message whenever something waits for you. It says only what kind of thing is waiting and links to it; no client details."
                : "Off. Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env.local to get a Telegram message whenever something waits for you. Set NB_APP_URL to include a link."}
            </p>
          </Card>

          <Card title="Storage">
            <p className="text-sm break-all text-ink-2">Data folder: <code className="text-xs">{DATA_DIR}</code></p>
            <p className="mt-2 text-xs text-ink-3">
              Database: {process.env.DATABASE_URL ? "remote (DATABASE_URL)" : "local SQLite file in the data folder"}. Back up the whole data folder regularly.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
