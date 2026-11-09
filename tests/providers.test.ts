import { describe, expect, it } from "vitest";
import { providerBlocker, PROVIDERS } from "../src/lib/llm/catalog";
import { assertComplete, assertGeminiComplete, feedGeminiLine, feedStreamLine, newStreamState } from "../src/lib/llm/openai-stream";

describe("client information rule (fail closed)", () => {
  it("blocks free Gemini until billing is confirmed", () => {
    expect(providerBlocker("gemini", "gemini-3.8-flash", { GEMINI_API_KEY: "k" })).toMatch(/not allowed/);
    expect(providerBlocker("gemini", "gemini-3.8-flash", { GEMINI_API_KEY: "k", GEMINI_PAID: "1" })).toBeNull();
  });
  it("blocks OpenRouter and Mistral until training is confirmed off", () => {
    expect(providerBlocker("openrouter", "x/y:free", { OPENROUTER_API_KEY: "k" })).toMatch(/not allowed/);
    expect(providerBlocker("openrouter", "x/y:free", { OPENROUTER_API_KEY: "k", OPENROUTER_TRAINING_OFF: "1" })).toBeNull();
    expect(providerBlocker("mistral", "m", { MISTRAL_API_KEY: "k" })).toMatch(/not allowed/);
    expect(providerBlocker("mistral", "m", { MISTRAL_API_KEY: "k", MISTRAL_PAID: "1" })).toBeNull();
  });
  it("allows local Ollama without a key, but not a remote server unless trusted", () => {
    expect(providerBlocker("ollama", "qwen3:8b", {})).toBeNull();
    expect(providerBlocker("ollama", "qwen3:8b", { OLLAMA_BASE_URL: "http://10.0.0.5:11434/v1" })).toMatch(/another computer/);
    expect(providerBlocker("ollama", "qwen3:8b", { OLLAMA_BASE_URL: "http://10.0.0.5:11434/v1", OLLAMA_REMOTE_OK: "1" })).toBeNull();
  });
  it("needs a model id and a key", () => {
    expect(providerBlocker("ollama", null, {})).toMatch(/No model id/);
    expect(providerBlocker("groq", "openai/gpt-oss-120b", {})).toMatch(/GROQ_API_KEY/);
    expect(providerBlocker("anthropic", "claude-sonnet-5-5", { ANTHROPIC_API_KEY: "k" })).toBeNull();
    expect(providerBlocker("claude-cli", null, {})).toBeNull();
  });
  it("every provider has a privacy verdict", () => {
    for (const p of Object.values(PROVIDERS)) expect(typeof p.privacy({}).note).toBe("string");
  });
});

describe("OpenAI-style stream", () => {
  it("collects text, model and usage", () => {
    const s = newStreamState();
    feedStreamLine(s, 'data: {"model":"m1","choices":[{"delta":{"content":"Hel"}}]}');
    expect(feedStreamLine(s, 'data: {"choices":[{"delta":{"content":"lo"},"finish_reason":"stop"}]}')).toBe("lo");
    feedStreamLine(s, 'data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":3}}');
    feedStreamLine(s, "data: [DONE]");
    feedStreamLine(s, ": keep-alive");
    expect(s.text).toBe("Hello");
    expect(s.model).toBe("m1");
    expect([s.tokensIn, s.tokensOut]).toEqual([12, 3]);
    expect(() => assertComplete(s)).not.toThrow();
  });
  it("fails on cut-off, errors and early end", () => {
    const cut = newStreamState();
    feedStreamLine(cut, 'data: {"choices":[{"delta":{"content":"x"},"finish_reason":"length"}]}');
    expect(() => assertComplete(cut)).toThrow(/cut off/);
    const err = newStreamState();
    feedStreamLine(err, 'data: {"error":{"message":"rate limited"}}');
    expect(() => assertComplete(err)).toThrow(/rate limited/);
    const early = newStreamState();
    feedStreamLine(early, 'data: {"choices":[{"delta":{"content":"half"}}]}');
    expect(() => assertComplete(early)).toThrow(/ended early/);
  });
});

describe("Gemini stream", () => {
  it("skips thoughts, counts thinking tokens as output", () => {
    const s = newStreamState();
    feedGeminiLine(s, 'data: {"candidates":[{"content":{"parts":[{"text":"plan","thought":true},{"text":"Answer"}]}}]}');
    feedGeminiLine(s, 'data: {"candidates":[{"content":{"parts":[{"text":"."}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":50,"candidatesTokenCount":2,"thoughtsTokenCount":40},"modelVersion":"gemini-3.8-flash"}');
    expect(s.text).toBe("Answer.");
    expect(s.tokensOut).toBe(42);
    expect(s.model).toBe("gemini-3.8-flash");
    expect(() => assertGeminiComplete(s)).not.toThrow();
  });
  it("fails on safety stops and token limits", () => {
    const s = newStreamState();
    feedGeminiLine(s, 'data: {"candidates":[{"content":{"parts":[{"text":"x"}]},"finishReason":"SAFETY"}]}');
    expect(() => assertGeminiComplete(s)).toThrow(/SAFETY/);
    const m = newStreamState();
    feedGeminiLine(m, 'data: {"candidates":[{"finishReason":"MAX_TOKENS"}]}');
    expect(() => assertGeminiComplete(m)).toThrow(/cut off/);
  });
});
