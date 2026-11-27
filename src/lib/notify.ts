import { isMockMode } from "./llm/config";

/**
 * A ping on your phone when something reaches your desk (Telegram). Off unless TELEGRAM_BOT_TOKEN and
 * TELEGRAM_CHAT_ID are set in .env.local. The message never carries client names, titles or content:
 * only what kind of thing is waiting and a link, so no client information leaves the app this way.
 */
const LABEL: Record<string, string> = {
  plan: "a plan to approve",
  question: "questions to answer",
  decision: "a decision",
  result: "a result to test",
  approval: "a document to approve",
};

/** The phone message. Pure, tested. */
export function notifyText(kind: string, href: string | null, appUrl: string | undefined, mock: boolean): string {
  const what = LABEL[kind] ?? "something";
  const link = appUrl && href ? `\n${appUrl.replace(/\/+$/, "")}${href}` : "";
  return `${mock ? "[MOCK] " : ""}NeuralBridge OS: ${what} is waiting for you.${link}`;
}

export function notifyConfigured(): boolean {
  return !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

/** Best effort: a failed ping never breaks the work, and the item is still on your dashboard. */
export async function notifyWaiting(kind: string, href: string | null): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: notifyText(kind, href, process.env.NB_APP_URL, isMockMode()), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    /* the dashboard still shows it */
  }
}
