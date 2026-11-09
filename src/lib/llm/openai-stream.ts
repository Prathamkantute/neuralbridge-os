/**
 * Reads the streamed reply of an OpenAI-style chat completions endpoint (Ollama, Groq, OpenRouter, Mistral, OpenAI).
 * Pure functions: unit-tested in tests/openai-stream.test.ts.
 */

export type StreamState = {
  text: string;
  model: string | null;
  finishReason: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  error: string | null;
  done: boolean;
};

export function newStreamState(): StreamState {
  return { text: "", model: null, finishReason: null, tokensIn: null, tokensOut: null, error: null, done: false };
}

/**
 * Feed one line of the server-sent event stream. Returns the new text in this line (for live progress), if any.
 * Lines that are not "data:" lines (comments, blank lines, keep-alives) are ignored.
 */
export function feedStreamLine(state: StreamState, rawLine: string): string {
  const line = rawLine.trim();
  if (!line.startsWith("data:")) return "";
  const data = line.slice(5).trim();
  if (!data) return "";
  if (data === "[DONE]") {
    state.done = true;
    return "";
  }
  let chunk: {
    model?: string;
    error?: { message?: string } | string;
    choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
  };
  try {
    chunk = JSON.parse(data);
  } catch {
    return "";
  }
  if (chunk.error) {
    state.error = typeof chunk.error === "string" ? chunk.error : chunk.error.message ?? "Unknown error from the provider.";
    return "";
  }
  if (chunk.model) state.model = chunk.model;
  if (chunk.usage) {
    if (typeof chunk.usage.prompt_tokens === "number") state.tokensIn = chunk.usage.prompt_tokens;
    if (typeof chunk.usage.completion_tokens === "number") state.tokensOut = chunk.usage.completion_tokens;
  }
  let added = "";
  for (const c of chunk.choices ?? []) {
    if (c.delta?.content) added += c.delta.content;
    if (c.finish_reason) state.finishReason = c.finish_reason;
  }
  state.text += added;
  return added;
}

/** Throws if the stream ended in a way that means the answer is not complete. */
export function assertComplete(state: StreamState): void {
  if (state.error) throw new Error(state.error);
  if (state.finishReason === "length") throw new Error("Output was cut off at the token limit. Raise max_tokens for this agent in config/agents.json.");
  if (state.finishReason === "content_filter") throw new Error("The provider's safety filter stopped the answer.");
  if (!state.finishReason && !state.done) throw new Error("The reply stream ended early. The answer may be incomplete, so it was not used.");
}

/**
 * Same idea for Google Gemini's streamed reply (streamGenerateContent with alt=sse).
 * Thinking tokens count as output tokens because they are billed as output.
 */
export function feedGeminiLine(state: StreamState, rawLine: string): string {
  const line = rawLine.trim();
  if (!line.startsWith("data:")) return "";
  const data = line.slice(5).trim();
  if (!data) return "";
  let chunk: {
    error?: { message?: string };
    modelVersion?: string;
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
    promptFeedback?: { blockReason?: string };
  };
  try {
    chunk = JSON.parse(data);
  } catch {
    return "";
  }
  if (chunk.error) {
    state.error = chunk.error.message ?? "Unknown error from Gemini.";
    return "";
  }
  if (chunk.promptFeedback?.blockReason) {
    state.error = `Gemini blocked the request (${chunk.promptFeedback.blockReason}).`;
    return "";
  }
  if (chunk.modelVersion) state.model = chunk.modelVersion;
  if (chunk.usageMetadata) {
    const u = chunk.usageMetadata;
    if (typeof u.promptTokenCount === "number") state.tokensIn = u.promptTokenCount;
    if (typeof u.candidatesTokenCount === "number" || typeof u.thoughtsTokenCount === "number") {
      state.tokensOut = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
    }
  }
  let added = "";
  const cand = chunk.candidates?.[0];
  for (const p of cand?.content?.parts ?? []) if (p.text && !p.thought) added += p.text;
  if (cand?.finishReason) state.finishReason = cand.finishReason;
  state.text += added;
  return added;
}

export function assertGeminiComplete(state: StreamState): void {
  if (state.error) throw new Error(state.error);
  if (state.finishReason === "MAX_TOKENS") throw new Error("Output was cut off at the token limit. Raise max_tokens for this agent in config/agents.json.");
  if (!state.finishReason) throw new Error("The Gemini reply stream ended early. The answer may be incomplete, so it was not used.");
  if (state.finishReason !== "STOP") throw new Error(`Gemini stopped early (${state.finishReason}). The answer was not used.`);
}

/** Read a streamed HTTP body line by line. */
export async function readLines(body: ReadableStream<Uint8Array>, onLine: (line: string) => void): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const l of lines) onLine(l);
  }
  buffer += decoder.decode();
  if (buffer) onLine(buffer);
}
