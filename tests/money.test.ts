import { describe, expect, it } from "vitest";
import {
  amountInWords,
  balanceDue,
  computeTotals,
  financialYear,
  formatINR,
  formatQty,
  formatRate,
  invoiceState,
  lineAmount,
  nextNumber,
  parseQty,
  parseRatePercent,
  parseRupees,
  quoteState,
} from "../src/lib/billing/money";

describe("parsing", () => {
  it("reads rupees into whole paise", () => {
    expect(parseRupees("1,25,000")).toBe(12_500_000);
    expect(parseRupees("₹ 1250.5")).toBe(125_050);
    expect(parseRupees("99.99")).toBe(9_999);
    expect(parseRupees("0", { allowZero: true })).toBe(0);
    expect(parseRupees("-500", { allowNegative: true })).toBe(-50_000);
  });
  it("rejects anything ambiguous", () => {
    expect(() => parseRupees("12.345")).toThrow();
    expect(() => parseRupees("12k")).toThrow();
    expect(() => parseRupees("-5")).toThrow(/negative/);
    expect(() => parseRupees("0")).toThrow(/zero/);
    expect(() => parseRupees("")).toThrow();
  });
  it("reads quantities and rates", () => {
    expect(parseQty("1")).toBe(1000);
    expect(parseQty("2.5")).toBe(2500);
    expect(parseQty("0.125")).toBe(125);
    expect(() => parseQty("0")).toThrow();
    expect(() => parseQty("1.2345")).toThrow();
    expect(parseRatePercent("18")).toBe(1800);
    expect(parseRatePercent("2.5%")).toBe(250);
    expect(parseRatePercent("")).toBe(0);
    expect(() => parseRatePercent("101")).toThrow();
  });
});

describe("totals", () => {
  it("rounds each line half up to the paisa", () => {
    expect(lineAmount(1000, 100_000)).toBe(100_000);
    expect(lineAmount(1500, 333)).toBe(500); // 499.5 -> 500
    expect(lineAmount(333, 1)).toBe(0); // 0.333 -> 0
    expect(lineAmount(500, 1)).toBe(1); // 0.5 -> 1
  });
  it("splits CGST and SGST equally and IGST in one", () => {
    const lines = [{ qtyMilli: 1000, unitPaise: 10_000_000 }, { qtyMilli: 2500, unitPaise: 1_234_567 }];
    const intra = computeTotals(lines, "cgst_sgst", 1800);
    expect(intra.subtotal).toBe(10_000_000 + 3_086_418); // 30,86,417.5 -> rounds up
    expect(intra.cgst).toBe(intra.sgst);
    expect(intra.tax).toBe(intra.cgst * 2);
    expect(intra.total).toBe(intra.subtotal + intra.tax);
    const inter = computeTotals(lines, "igst", 1800);
    expect(inter.igst).toBe(Math.round((13_086_418 * 18) / 100));
    expect(inter.cgst + inter.sgst).toBe(0);
  });
  it("refuses tax settings that do not make sense", () => {
    const l = [{ qtyMilli: 1000, unitPaise: 100 }];
    expect(() => computeTotals(l, "none", 1800)).toThrow();
    expect(() => computeTotals(l, "igst", 0)).toThrow();
    expect(computeTotals(l, "none", 0).total).toBe(100);
  });
  it("handles very large amounts exactly", () => {
    const t = computeTotals([{ qtyMilli: 1_000_000, unitPaise: 9_000_000_000 }], "igst", 1800);
    expect(t.subtotal).toBe(9_000_000_000_000);
    expect(t.igst).toBe(1_620_000_000_000);
  });
});

describe("formatting", () => {
  it("uses Indian grouping", () => {
    expect(formatINR(12_500_050)).toBe("₹1,25,000.50");
    expect(formatINR(100_000_000_00)).toBe("₹10,00,00,000.00");
    expect(formatINR(5)).toBe("₹0.05");
    expect(formatINR(-50_000)).toBe("-₹500.00");
    expect(formatQty(2500)).toBe("2.5");
    expect(formatQty(1000)).toBe("1");
    expect(formatRate(1800)).toBe("18%");
    expect(formatRate(250)).toBe("2.5%");
  });
  it("writes amounts in words, Indian style", () => {
    expect(amountInWords(12_500_050)).toBe("Rupees One Lakh Twenty-Five Thousand and Fifty Paise Only");
    expect(amountInWords(1_00_00_000_00)).toBe("Rupees One Crore Only");
    expect(amountInWords(2_36_000_00)).toBe("Rupees Two Lakh Thirty-Six Thousand Only");
    expect(amountInWords(101)).toBe("Rupees One and One Paise Only");
  });
});

describe("numbering and status", () => {
  it("uses the Indian financial year", () => {
    expect(financialYear("2026-03-31")).toBe("2025-26");
    expect(financialYear("2026-04-01")).toBe("2026-27");
    expect(financialYear("2099-12-01")).toBe("2099-00");
  });
  it("numbers without gaps within a year", () => {
    expect(nextNumber("NB", "2026-27", [])).toBe("NB/2026-27/0001");
    expect(nextNumber("NB", "2026-27", ["NB/2026-27/0001", "NB/2026-27/0002", "NB/2025-26/0009", "Q/2026-27/0005"])).toBe("NB/2026-27/0003");
  });
  it("works out what is owed, counting TDS as paid", () => {
    const total = 11_800_000;
    expect(balanceDue(total, [{ amount_paise: 10_800_000, tds_paise: 1_000_000 }])).toBe(0);
    expect(invoiceState({ status: "issued", total_paise: total, due_date: "2026-10-01" }, [], "2026-10-07")).toBe("overdue");
    expect(invoiceState({ status: "issued", total_paise: total, due_date: "2026-10-30" }, [{ amount_paise: 100, tds_paise: 0 }], "2026-10-07")).toBe("part_paid");
    expect(invoiceState({ status: "issued", total_paise: total, due_date: null }, [{ amount_paise: total, tds_paise: 0 }], "2026-10-07")).toBe("paid");
    expect(invoiceState({ status: "issued", total_paise: 100, due_date: null }, [{ amount_paise: 200, tds_paise: 0 }], "2026-10-07")).toBe("overpaid");
    // A reversal (negative payment) reopens the balance.
    expect(balanceDue(100, [{ amount_paise: 100, tds_paise: 0 }, { amount_paise: -100, tds_paise: 0 }])).toBe(100);
    expect(quoteState({ status: "sent", valid_until: "2026-10-01" }, "2026-10-07")).toBe("expired");
    expect(quoteState({ status: "accepted", valid_until: "2026-10-01" }, "2026-10-07")).toBe("accepted");
  });
});
