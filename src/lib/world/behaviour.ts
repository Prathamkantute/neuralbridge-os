/**
 * What a character is allowed to look like it is doing, given its recorded status (CLAUDE.md rule 6).
 * Pure functions, unit-tested. The engine asks these before drawing anything that could look like work.
 */
import type { StationStatus } from "../floor-state";

export type Arms = "down" | "swing" | "desk" | "up" | "face" | "carry" | "chin";

/** Busy agents (thinking, working, failed) belong at their desk and go straight there. */
export function needsDesk(status: StationStatus | undefined): boolean {
  return status === "thinking" || status === "working" || status === "failed";
}

/** A meeting with no recorded decision after this long is treated as over, so a crash never looks like a live meeting. */
export const MEETING_MAX_MINUTES = 15;

/**
 * An employee stands at the meeting table only while it is in a recorded boardroom meeting and not busy.
 * Busy (thinking, working, failed) always wins: it goes to its desk.
 */
export function goesToMeeting(status: StationStatus | undefined, meetingSince: string | null | undefined, now: number): boolean {
  if (!meetingSince || needsDesk(status)) return false;
  const age = now - Date.parse(meetingSince);
  return age >= 0 && age < MEETING_MAX_MINUTES * 60_000;
}

/** An agent is "quiet" when it is busy but nothing has been recorded for this many seconds. */
export const QUIET_AFTER_SECONDS = 20;

export type PostureInput = {
  status: StationStatus | undefined;
  seatedAtDesk: boolean;
  onLoungeSeat: boolean;
  moving: boolean;
  /** Carrying a handover to another desk (only ever because of a recorded handoff event). */
  delivering: boolean;
  /** The one-off cheer just after a recorded finish. */
  celebrating: boolean;
  quiet: boolean;
  reducedMotion: boolean;
};

/**
 * Arms, and whether the hands type. Typing only ever happens while the agent is working, seated at its desk,
 * and still sending updates. Idle agents never type and never hold papers.
 */
export function posture(p: PostureInput): { arms: Arms; typing: boolean } {
  if (p.delivering) return { arms: "carry", typing: false };
  if (p.celebrating) return { arms: "up", typing: false };
  if (p.seatedAtDesk) {
    if (p.status === "failed") return { arms: "face", typing: false };
    if (p.status === "thinking") return { arms: "chin", typing: false };
    return { arms: "desk", typing: p.status === "working" && !p.quiet && !p.reducedMotion };
  }
  if (p.onLoungeSeat) return { arms: "down", typing: false };
  return { arms: p.moving ? "swing" : "down", typing: false };
}

/**
 * How a recorded handover is shown. The sender walks the paper over only when it is free to;
 * a busy sender stays at its desk and the work flies over as a paper plane. With reduced motion nothing moves.
 */
export function handoverStyle(o: { senderIsAgent: boolean; senderBusy: boolean; senderDelivering: boolean; reducedMotion: boolean; canReach: boolean }): "walk" | "fly" | "none" {
  if (o.reducedMotion) return "none";
  if (!o.senderIsAgent || o.senderBusy || o.senderDelivering || !o.canReach) return "fly";
  return "walk";
}

/** Pets react only to real things: the jaguar to something waiting for you, the panda to a finished task. */
export function petReaction(kind: "jaguar" | "panda" | "hamster", o: { waiting: number; taskJustFinished: boolean }): "visit-you" | "clap" | null {
  if (kind === "jaguar" && o.waiting > 0) return "visit-you";
  if (kind === "panda" && o.taskJustFinished) return "clap";
  return null;
}
