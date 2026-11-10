import { describe, expect, it } from "vitest";
import { indiaDayStart } from "../src/lib/events";

describe("indiaDayStart", () => {
  it("is midnight India time, as UTC", () => {
    // 10 Nov 20:00 UTC is 11 Nov 01:30 in India, so the day began at 10 Nov 18:30 UTC.
    expect(indiaDayStart(new Date("2026-11-10T20:00:00Z"))).toBe("2026-11-10T18:30:00.000Z");
    // 11 Nov 10:00 UTC is 15:30 in India, same day.
    expect(indiaDayStart(new Date("2026-11-11T10:00:00Z"))).toBe("2026-11-10T18:30:00.000Z");
  });
});
