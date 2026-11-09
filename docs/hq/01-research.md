# 2. Provider research · 3. Capability and cost comparison

**Verified 10 Nov 2026** by reading each provider's official page (URLs below). Prices are USD per 1 million tokens. "Not stated" means the page did not say it; nothing was filled in from memory. Free tiers can change or end at any time, so none of them is treated as a guaranteed budget.

Anthropic prices come from Anthropic's Claude API reference bundled with Claude Code (cached 6 Oct 2026). **Re-check them on Anthropic's pricing page before setting budgets.**

## 2.1 Summary: who can do what for us

| Provider | Free tier? | Cleared for CLIENT data today? | Best use for us |
|---|---|---|---|
| Anthropic API | No | Yes (API data not used for training) | Premium reasoning (Opus 5.5), writing and code (Sonnet 5.5), **cheap routine work (Haiku 5.5)** |
| Groq | Yes (numbers not captured) | Yes (no retention by default; Zero Data Retention available) | Very fast, cheap routine work (`openai/gpt-oss-120b`, `gpt-oss-20b`) |
| Google Gemini | Yes, but the free tier **may be used to improve Google products and human-reviewed** | Paid tier only (`GEMINI_PAID=1`) | Second-opinion checker from a different company, long documents, web-grounded research (paid) |
| OpenAI | No | Yes (catalog says API data is not used for training by default) | Optional alternative premium and cheap tiers |
| Mistral | Free mode with lowest limits; data-use terms unclear | Paid only (`MISTRAL_PAID=1`) | Optional; not needed for the MVP |
| OpenRouter | Yes: `:free` models, 20 requests/min, 50/day (1,000/day after buying $10 of credits) | Only with training providers turned off (`OPENROUTER_TRAINING_OFF=1`) | Trying open models for PUBLIC work |
| Cerebras | **No permanent free tier**: $5 trial credit, expires after 30 days | Not verified (data-use answers not on the pages read) | Not for the MVP |
| Cloudflare Workers AI | 10,000 Neurons/day free | Not verified (no data-use statement on the pages read) | Not for the MVP |
| Hugging Face Inference Providers | **No free credits for free accounts.** PRO: $2.00 of credits/month | Depends on the underlying provider | Not for the MVP |
| DeepSeek | No free tier; very low prices | **No**: data is "processed and stored in People's Republic of China"; training opt-out exists; API coverage unclear | PUBLIC work only, if you approve (decision D5) |
| Ollama (local) | Free, nothing leaves the laptop | Yes | Private small jobs, *after* a speed test on this laptop |

## 2.2 Anthropic (API key)

| Model id | Input | Output | Cache read | Context | Notes |
|---|---|---|---|---|---|
| `claude-opus-5-5` | $4.00 | $20.00 | $0.20 | 1M | Escalation tier. Thinking is always on; effort defaults to `medium` |
| `claude-sonnet-5-5` | $2.00 | $10.00 | $0.20 | 1M | Writing, code, analysis |
| `claude-haiku-5-5` | $0.10 | $0.50 | not stated | 1M | Price for prompts up to 100K tokens ($0.50 / $2.50 beyond) |

Batch requests are half price. Prompt-cache reads cost about a tenth of normal input. Thinking tokens are billed as output, so real output cost can be higher than the visible answer.

## 2.3 Google Gemini API

Sources: [pricing](https://ai.google.dev/gemini-api/docs/pricing), [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [models](https://ai.google.dev/gemini-api/docs/models), [terms](https://ai.google.dev/gemini-api/terms). All four redirected to aistudio.google.com/docs/…

| Model id | Free tier | Paid input | Paid output |
|---|---|---|---|
| `gemini-3.8-flash` | Yes | $0.75 until 31 Dec 2026, **$1.50 from 1 Jan 2027** | $3.75, then **$7.50** |
| `gemini-3.6-flash` | Yes | same as 3.8 Flash | same as 3.8 Flash |
| `gemini-3.5-flash-lite` | Yes | $0.30 | $2.50 |
| `gemini-3.1-flash-lite` | Yes | $0.25 | $1.50 |
| `gemini-3.1-pro-preview` | No | $2.00 (≤200K) | $12.00 (≤200K) |
| `gemini-4-argon` | No | $2.00 until 30 Nov 2026, **$4.00 from 1 Dec 2026** | $10.00, then **$20.00** |

- Free-tier requests per minute and per day: **not stated** on the docs; they are shown only in AI Studio.
- Free tier data use (terms): Google uses unpaid content "to provide, improve, and develop" its products, and "human reviewers may read, annotate, and process your API input and output". The terms also say: "Do not submit sensitive, confidential, or personal information to the Unpaid Services." Paid tier: Google "doesn't use your prompts … or responses to improve our products".
- Google Search grounding on Gemini 3 and newer: **not available on the free tier**. Paid: 5,000 searches/month free, then $14 per 1,000 (cap 1,500/day).
- `gemini-2.5-pro` and `gemini-2.5-flash` are deprecated and re-routed on 1 Dec 2026, so do not build on them.
- India-specific terms: not stated.

## 2.4 Groq

Sources: [rate limits](https://console.groq.com/docs/rate-limits), [models](https://console.groq.com/docs/models), [your data](https://console.groq.com/docs/your-data), [OpenAI compatibility](https://console.groq.com/docs/openai). Endpoint: `https://api.groq.com/openai/v1`.

| Model id | Status | Input | Output | Context / max output |
|---|---|---|---|---|
| `openai/gpt-oss-120b` | production | $0.15 | $0.60 | 131,072 / 65,536 |
| `openai/gpt-oss-20b` | production | $0.075 | $0.30 | 131,072 / 65,536 |
| `llama-3.3-70b-versatile` | production | "Contact sales" | | 131,072 / 32,768 |
| `llama-3.1-8b-instant` | production | "Contact sales" | | 131,072 / 131,072 |
| `qwen/qwen3.8-27b` | **preview** (evaluation only) | $0.80 | $4.00 | 131,072 / 16,384 |

- A free plan exists, but the free-plan numbers could not be read reliably (the page's tabs were ambiguous). **Read them in the Groq console before relying on them.**
- Data: "By default, Groq does not retain customer data for inference requests." Abuse logs are kept up to 30 days. Zero Data Retention can be switched on. Data sits in Google Cloud buckets in the United States.

## 2.5 OpenAI

Source: [pricing](https://developers.openai.com/api/docs/pricing) (redirected from platform.openai.com). No general free API tier.

| Model id | Input | Output | Cached input |
|---|---|---|---|
| `gpt-6-astra` | $10.00 | $50.00 | $1.00 |
| `gpt-6.1-sol` | $2.00 | $10.00 | $0.10 |
| `gpt-6.1-terra` | $1.00 | $5.00 | $0.05 |
| `gpt-6-luna` | $0.10 | $0.50 | $0.01 |
| `gpt-5-nano` | $0.05 | $0.40 | $0.005 |

## 2.6 Others (short)

| Provider | Facts read | Source |
|---|---|---|
| OpenRouter | `:free` models: 20 requests/min, 50/day with less than $10 credits, 1,000/day once $10 bought; failed attempts count. Some free providers state that inputs "may be retained and used to train". Training providers can be switched off per account (separately for free and paid models). Free models listed include `google/gemma-4-26b-a4b-it:free` and `nvidia/nemotron-3-ultra-550b-a55b:free` | [limits](https://openrouter.ai/docs/api-reference/limits), [privacy](https://openrouter.ai/docs/features/privacy-and-logging), [free models](https://openrouter.ai/collections/free-models) |
| Cerebras | Free trial: $5 credits, expire in 30 days; 5 requests/min, 1M tokens/day. Paid: `gpt-oss-120b` $0.35 / $0.75; `qwen-3.8-27b` $0.99 / $1.49. Data-use answers not on the pages read | [rate limits](https://inference-docs.cerebras.ai/support/rate-limits), [models](https://inference-docs.cerebras.ai/models/overview) |
| Cloudflare Workers AI | 10,000 Neurons/day free, then $0.011 per 1,000 Neurons; 300 requests/min for text models (20 for paid-only models) | [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [limits](https://developers.cloudflare.com/workers-ai/platform/limits/) |
| Hugging Face | Free accounts: no monthly credits. PRO: $2.00/month credits. Charges provider rates with no extra fee | [pricing](https://huggingface.co/docs/inference-providers/pricing) |
| Mistral | Free mode exists with the lowest limits (numbers only in the console). Current names: Mistral Large 4, Mistral Small 4, Codestral 25.08, Ministral 3. The two Devstral models are past their retirement dates. Example price: Mistral Large "$0.5 /M tokens in and $1.5 /M tokens out" | [models](https://docs.mistral.ai/getting-started/models/), [pricing](https://mistral.ai/pricing) |
| DeepSeek | `deepseek-flash`: input $0.30 peak / $0.15 off-peak (cache hit $0.006 / $0.003), output $1.20 / $0.60. `deepseek-v4-pro`: $1.32 / $0.66 in, $3.96 / $1.98 out. 1M context. Off-peak is half price. Privacy policy: data processed and stored in the People's Republic of China, used to train models, opt-out right exists. Whether API traffic is covered is not stated | [pricing](https://api-docs.deepseek.com/quick_start/pricing), [privacy](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) |

## 2.7 Local inference on this laptop (measured hardware, not assumed)

Hardware read on 10 Nov 2026: **NVIDIA GeForce RTX 3050 Laptop GPU, 4,096 MiB VRAM**, 15.8 GB RAM, AMD Ryzen 7 7435HS, Windows 11. Ollama is **not installed**.

Download sizes from [ollama.com/library](https://ollama.com/library):

| Fits in 4 GB VRAM (download under ~3.5 GB) | Size | Needs CPU offload (bigger than VRAM) | Size |
|---|---|---|---|
| `qwen3:4b` (instruct-2507, 256K context) | 2.5 GB | `qwen3:8b` | 5.2 GB |
| `phi4-mini` (128K) | 2.5 GB | `qwen2.5-coder:7b` | 4.7 GB |
| `llama3.2:3b` (128K) | 2.0 GB | `deepseek-r1:8b` | 5.2 GB |
| `qwen2.5-coder:3b` (32K) | 1.9 GB | `gemma3:12b` | 8.2 GB |
| `gemma3:4b` (128K, reads images) | 3.4 GB (tight once context memory is added) | `qwen3:14b` | 9.3 GB |
| `nomic-embed-text` (embeddings) | 274 MB | | |

What this means:
- Ollama's default context is **4,096 tokens** (`OLLAMA_CONTEXT_LENGTH` changes it). A bigger context needs more VRAM, so a 2.5 GB model plus a long context may spill to the CPU.
- Speeds are **not stated anywhere and must be measured** (decision D6). The plan is a short benchmark of 3 models × 3 task types, recording tokens per second and pass/fail.
- Realistic local roles: tidying notes, classification, extraction, embeddings. **Not** contracts, prices, architecture or code review.

## 2.8 Claude subscription rules (why automation needs an API key)

Sources: [Claude Code legal and compliance](https://code.claude.com/docs/en/legal-and-compliance), [Using Claude Code with Pro/Max](https://support.claude.com/en/articles/11145838-using-claude-code-with-your-pro-or-max-plan), [Consumer Terms](https://www.anthropic.com/legal/consumer-terms).

- Consumer Terms forbid accessing the services "through automated or non-human means, whether through a bot, script, or otherwise", "Except when you are accessing our Services via an Anthropic API Key or where we otherwise explicitly permit it".
- Claude Code legal page: "Developers building products or services that interact with Claude's capabilities, including those using the Agent SDK, should use API key authentication". It also says usage limits "assume ordinary, individual usage of Claude Code and the Agent SDK".
- The same page does not prevent "an end user from signing in to the unmodified Claude Code binary with their own Claude subscription".
- Pro and Max have "a five-hour session limit and a weekly limit". During this research, one test run showed your plan at **92% of its 5-hour window**.

**Conclusion:** your own interactive use of Claude Code is fine. An HQ that sends work to your login on its own schedule is not. The router therefore treats `claude-cli` as "only when the CEO starts it".

---

# 3. Capability and cost comparison

Prices are converted to rupees at the **RBI reference rate of ₹95.2492 per USD (6 Nov 2026**, from the [MSEI RBI reference rate archive](https://www.msei.in/markets/Currency/Historical-Data/RBIReferenceRateArchives.aspx)), rounded. Card foreign-exchange fees and GST on imported services are **[TO CONFIRM: with your CA]** and are not included.

**Cost of one task.** Routine = 6,000 tokens in + 1,500 out (a short summary or extraction). Heavy = 30,000 in + 6,000 out (a SOW draft). Thinking tokens and retries are extra; the budgets in 04-plan.md add a ×2 safety factor for them.

| Model | Cleared for CLIENT? | Routine task | ₹ | Heavy task | ₹ |
|---|---|---|---|---|---|
| `claude-haiku-5-5` | Yes | $0.00135 | ₹0.13 | $0.0060 | ₹0.57 |
| `gpt-6-luna` | Yes | $0.00135 | ₹0.13 | $0.0060 | ₹0.57 |
| `openai/gpt-oss-120b` (Groq) | Yes | $0.0018 | ₹0.17 | $0.0081 | ₹0.77 |
| `gemini-3.1-flash-lite` (paid) | Yes, with `GEMINI_PAID=1` | $0.00375 | ₹0.36 | $0.0165 | ₹1.57 |
| `deepseek-flash` (peak) | **No (PUBLIC only)** | $0.0036 | ₹0.34 | $0.0162 | ₹1.54 |
| `gemini-3.5-flash-lite` (paid) | Yes, with `GEMINI_PAID=1` | $0.00555 | ₹0.53 | $0.0240 | ₹2.29 |
| `gemini-3.8-flash` (paid, from 1 Jan 2027) | Yes, with `GEMINI_PAID=1` | $0.02025 | ₹1.93 | $0.0900 | ₹8.57 |
| `claude-sonnet-5-5` | Yes | $0.0270 | ₹2.57 | $0.1200 | ₹11.43 |
| `gemini-3.1-pro-preview` | Yes, with `GEMINI_PAID=1` | $0.0300 | ₹2.86 | $0.1320 | ₹12.57 |
| `claude-opus-5-5` | Yes | $0.0540 | ₹5.14 | $0.2400 | ₹22.86 |

How each figure is worked out: (input tokens × input price + output tokens × output price) ÷ 1,000,000. For example, Haiku 5.5 routine = (6,000 × 0.10 + 1,500 × 0.50) ÷ 1,000,000 = $0.00135.

**Capability.** We have **no measured quality numbers** for these models on NeuralBridge work. Price per call is not cost per *accepted* deliverable. Milestone M6 (04-plan.md) runs a small evaluation set so that the router learns real success rates. Until then the router uses a conservative capability ranking, `opus > sonnet ≈ gemini-pro > gpt-oss-120b ≈ gemini-flash > haiku ≈ flash-lite > local`. That ranking is an **assumption**: if it is wrong, routing quality changes, and the evaluation corrects it.
