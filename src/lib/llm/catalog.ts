/**
 * Every AI provider the app can use, where its key lives, and whether client information may be sent to it.
 *
 * Client information rule (fail closed): if a provider may use what we send to train its models,
 * no agent may run on it, because every agent sees the client's register. You switch a provider on
 * for client work only after you have checked its terms yourself and set the matching flag in .env.local.
 */

export type ProviderId = "anthropic" | "claude-cli" | "gemini" | "ollama" | "groq" | "openrouter" | "mistral" | "openai";

export const PROVIDER_IDS: ProviderId[] = ["anthropic", "claude-cli", "gemini", "ollama", "groq", "openrouter", "mistral", "openai"];

type Env = Record<string, string | undefined>;

export type PrivacyVerdict = { ok: boolean; note: string };

export type ProviderInfo = {
  label: string;
  /** What this provider is best at, in plain words. Shown in Settings. */
  goodFor: string;
  /** Environment variable that holds the API key, or null when no key is needed. */
  keyEnv: string | null;
  /** OpenAI-style chat completions endpoint base (ends in /v1 or similar). Null for providers with their own API. */
  baseUrl: ((env: Env) => string) | null;
  /** Send stream_options.include_usage (some providers reject unknown fields). */
  streamUsage: boolean;
  /** Where to get a key or the software. */
  site: string;
  privacy: (env: Env) => PrivacyVerdict;
};

function isLocalUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
  } catch {
    return false;
  }
}

export function ollamaBase(env: Env): string {
  return (env.OLLAMA_BASE_URL || "http://127.0.0.1:11434/v1").replace(/\/+$/, "");
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  anthropic: {
    label: "Claude (Anthropic API)",
    goodFor: "Contracts, SOWs, careful long writing, planning, reviewing.",
    keyEnv: "ANTHROPIC_API_KEY",
    baseUrl: null,
    streamUsage: false,
    site: "https://console.anthropic.com",
    privacy: () => ({ ok: true, note: "API data is not used for training under Anthropic's commercial terms." }),
  },
  "claude-cli": {
    label: "Claude Code (on this laptop)",
    goodFor: "Code, and web research with sources.",
    keyEnv: null,
    baseUrl: null,
    streamUsage: false,
    site: "https://claude.com/claude-code",
    privacy: () => ({
      ok: true,
      note: "Uses your Claude login. On a Pro or Max plan, turn off \"Help improve Claude\" in claude.ai privacy settings so client text is not used for training.",
    }),
  },
  gemini: {
    label: "Google Gemini",
    goodFor: "A second opinion from a different company. Very long documents.",
    keyEnv: "GEMINI_API_KEY",
    baseUrl: null,
    streamUsage: false,
    site: "https://aistudio.google.com",
    privacy: (env) =>
      env.GEMINI_PAID === "1"
        ? { ok: true, note: "You confirmed billing is on for this key (GEMINI_PAID=1). Paid-tier data is not used to improve Google's products." }
        : {
            ok: false,
            note: "On the free tier, Google may use what you send to improve its products, so client information must not go there. Turn on billing for this key in Google AI Studio, then set GEMINI_PAID=1 in .env.local.",
          },
  },
  ollama: {
    label: "Ollama (free, runs on this laptop)",
    goodFor: "Private, free, simple jobs: tidy notes, summaries, rewording. Not for contracts or prices.",
    keyEnv: null,
    baseUrl: ollamaBase,
    streamUsage: true,
    site: "https://ollama.com/download",
    privacy: (env) =>
      isLocalUrl(ollamaBase(env)) || env.OLLAMA_REMOTE_OK === "1"
        ? { ok: true, note: isLocalUrl(ollamaBase(env)) ? "Runs on this laptop. Nothing leaves it." : "Remote Ollama server you marked as trusted (OLLAMA_REMOTE_OK=1)." }
        : { ok: false, note: "OLLAMA_BASE_URL points to another computer, so client text would leave this laptop. Set OLLAMA_REMOTE_OK=1 only if you trust that server." },
  },
  groq: {
    label: "Groq (free tier)",
    goodFor: "Very fast open models for quick, low-risk jobs.",
    keyEnv: "GROQ_API_KEY",
    baseUrl: () => "https://api.groq.com/openai/v1",
    streamUsage: true,
    site: "https://console.groq.com",
    privacy: () => ({ ok: true, note: "Groq says it does not keep your inputs by default. Turn on Zero Data Retention in its Data Controls for extra safety." }),
  },
  openrouter: {
    label: "OpenRouter (many models, some free)",
    goodFor: "Trying other open models, including free ones.",
    keyEnv: "OPENROUTER_API_KEY",
    baseUrl: () => "https://openrouter.ai/api/v1",
    streamUsage: true,
    site: "https://openrouter.ai",
    privacy: (env) =>
      env.OPENROUTER_TRAINING_OFF === "1"
        ? { ok: true, note: "You confirmed training is switched off for free and paid models in your OpenRouter privacy settings (OPENROUTER_TRAINING_OFF=1)." }
        : {
            ok: false,
            note: "Some OpenRouter providers, often the free ones, may train on what you send. In OpenRouter privacy settings, turn off providers that may train on inputs (for free and paid models), then set OPENROUTER_TRAINING_OFF=1.",
          },
  },
  mistral: {
    label: "Mistral",
    goodFor: "European models; good at short writing and summaries.",
    keyEnv: "MISTRAL_API_KEY",
    baseUrl: () => "https://api.mistral.ai/v1",
    streamUsage: false,
    site: "https://console.mistral.ai",
    privacy: (env) =>
      env.MISTRAL_PAID === "1"
        ? { ok: true, note: "You confirmed you are on a paid Mistral plan (MISTRAL_PAID=1)." }
        : { ok: false, note: "Requests on Mistral's free Experiment plan may be used to train its models. Move to a paid plan, then set MISTRAL_PAID=1." },
  },
  openai: {
    label: "OpenAI",
    goodFor: "Optional. Not used by default.",
    keyEnv: "OPENAI_API_KEY",
    baseUrl: () => "https://api.openai.com/v1",
    streamUsage: true,
    site: "https://platform.openai.com",
    privacy: () => ({ ok: true, note: "API data is not used for training by default." }),
  },
};

export function providerInfo(id: string): ProviderInfo | undefined {
  return (PROVIDERS as Record<string, ProviderInfo>)[id];
}

/**
 * Why an agent on this provider cannot run, or null if it can. Pure: takes the environment as input so it is unit-tested.
 */
export function providerBlocker(provider: ProviderId, model: string | null, env: Env): string | null {
  const info = PROVIDERS[provider];
  if (!info) return `Unknown provider "${provider}".`;
  if (provider !== "claude-cli" && !model) return "No model id set for this agent in config/agents.json.";
  if (info.keyEnv && !env[info.keyEnv]) return `${info.keyEnv} is not set in .env.local.`;
  const p = info.privacy(env);
  if (!p.ok) return `Client information is not allowed on this provider yet. ${p.note}`;
  return null;
}
