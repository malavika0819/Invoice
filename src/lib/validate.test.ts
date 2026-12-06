import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({
  getNonRejectedInvoices: vi.fn().mockResolvedValue([]),
}));

import { validateInvoice, type ValidatableInvoiceInput } from "./validate";

function makeBaseInput(
  overrides: Partial<ValidatableInvoiceInput> = {}
): ValidatableInvoiceInput {
  return {
    file_hash: "abc123",
    supplier_name: "Thames Valley Civil Works Ltd",
    supplier_vat_number: "GB412987654",
    bill_to_name: "Camden Council",
    invoice_number: "INV-2026-999",
    invoice_date: "2026-11-15",
    due_date: "2026-12-15",
    po_number: "PO-45100",
    currency: "GBP",
    subtotal: 1000,
    vat_amount: 200,
    discount: 0,
    total_amount: 1200,
    line_items: [
      { description: "Road repair", quantity: 1, unit_price: 1000, amount: 1000 },
    ],
    confidence: "high",
    extraction_notes: null,
    ...overrides,
  };
}

describe("validateInvoice", () => {
  const originalCouncilName = process.env.COUNCIL_NAME;
  const originalThreshold = process.env.REVIEW_THRESHOLD_GBP;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T12:00:00Z"));
    process.env.COUNCIL_NAME = "Camden Council";
    process.env.REVIEW_THRESHOLD_GBP = "5000";
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalCouncilName === undefined) {
      delete process.env.COUNCIL_NAME;
    } else {
      process.env.COUNCIL_NAME = originalCouncilName;
    }
    if (originalThreshold === undefined) {
      delete process.env.REVIEW_THRESHOLD_GBP;
    } else {
      process.env.REVIEW_THRESHOLD_GBP = originalThreshold;
    }
  });

  it("warns when bill_to_name does not match COUNCIL_NAME", async () => {
    const res = await validateInvoice(
      makeBaseInput({ bill_to_name: "Acme Logistics Ltd" })
    );
    expect(res.status).toBe("needs_review");
    expect(res.flags).toContainEqual(
      expect.objectContaining({
        code: "BILL_TO_MISMATCH",
        severity: "warning",
        message: "Invoice is addressed to Acme Logistics Ltd, not the council",
      })
    );
  });

  it("does not match when only COUNCIL_NAME contains bill_to_name (reverse match disallowed)", async () => {
    process.env.COUNCIL_NAME = "London Borough of Camden";
    const res = await validateInvoice(makeBaseInput({ bill_to_name: "Camden" }));
    expect(res.status).toBe("needs_review");
    expect(res.flags).toContainEqual(
      expect.objectContaining({
        code: "BILL_TO_MISMATCH",
        severity: "warning",
        message: "Invoice is addressed to Camden, not the council",
      })
    );
  });

  it("warns when COUNCIL_NAME is set and bill_to_name is null", async () => {
    const res = await validateInvoice(makeBaseInput({ bill_to_name: null }));
    expect(res.status).toBe("needs_review");
    expect(res.flags).toContainEqual(
      expect.objectContaining({
        code: "BILL_TO_MISSING",
        severity: "warning",
        message: "Could not read who this invoice is addressed to",
      })
    );
  });

  it("accepts case-insensitive whitespace-normalized match when bill_to_name contains COUNCIL_NAME", async () => {
    const res = await validateInvoice(
      makeBaseInput({
        bill_to_name: "  London Borough of   camden   council - AP ",
      })
    );
    expect(res.flags.some((f) => f.code.startsWith("BILL_TO_"))).toBe(false);
    expect(res.status).toBe("safe_to_approve");
  });

  it("does not flag an invoice with a valid discount (subtotal + tax - discount = total)", async () => {
    const res = await validateInvoice(
      makeBaseInput({
        subtotal: 1000,
        vat_amount: 200,
        discount: 100,
        total_amount: 1100,
      })
    );
    expect(res.flags).toEqual([]);
    expect(res.status).toBe("safe_to_approve");
  });

  it("allows total within 0.02 tolerance when discount is applied", async () => {
    const res = await validateInvoice(
      makeBaseInput({
        subtotal: 1000,
        vat_amount: 200,
        discount: 100,
        total_amount: 1100.01,
      })
    );
    expect(res.flags.some((f) => f.code === "TOTAL_MISMATCH")).toBe(false);
  });

  it("flags TOTAL_MISMATCH when total ignores discount beyond 0.02 tolerance", async () => {
    const res = await validateInvoice(
      makeBaseInput({
        subtotal: 1000,
        vat_amount: 200,
        discount: 100,
        total_amount: 1200,
      })
    );
    expect(res.flags.some((f) => f.code === "TOTAL_MISMATCH")).toBe(true);
    expect(res.status).toBe("needs_review");
  });

  it("skips UK VAT-rate check for non-GBP currencies while keeping currency warning", async () => {
    const res = await validateInvoice(
      makeBaseInput({
        currency: "USD",
        subtotal: 1000,
        vat_amount: 85,
        total_amount: 1085,
      })
    );
    expect(res.flags.some((f) => f.code === "NON_GBP_CURRENCY")).toBe(true);
    expect(res.flags.some((f) => f.code === "UNUSUAL_VAT_RATE")).toBe(false);
  });

  it("runs UK VAT-rate check when currency is GBP", async () => {
    const res = await validateInvoice(
      makeBaseInput({
        currency: "GBP",
        subtotal: 1000,
        vat_amount: 85,
        total_amount: 1085,
      })
    );
    expect(res.flags.some((f) => f.code === "UNUSUAL_VAT_RATE")).toBe(true);
  });

  it("applies review threshold only when currency is GBP", async () => {
    const gbpRes = await validateInvoice(
      makeBaseInput({
        currency: "GBP",
        subtotal: 5000,
        vat_amount: 1000,
        total_amount: 6000,
        line_items: [
          { description: "Works", quantity: 1, unit_price: 5000, amount: 5000 },
        ],
      })
    );
    expect(gbpRes.flags.some((f) => f.code === "ABOVE_REVIEW_THRESHOLD")).toBe(
      true
    );

    const usdRes = await validateInvoice(
      makeBaseInput({
        currency: "USD",
        subtotal: 5500,
        vat_amount: 500,
        total_amount: 6000,
        line_items: [
          { description: "Works", quantity: 1, unit_price: 5500, amount: 5500 },
        ],
      })
    );
    expect(usdRes.flags.some((f) => f.code === "NON_GBP_CURRENCY")).toBe(true);
    expect(usdRes.flags.some((f) => f.code === "ABOVE_REVIEW_THRESHOLD")).toBe(
      false
    );
  });

  it("flags invoices over 180 days old with actual age in months", async () => {
    const staleRes = await validateInvoice(
      makeBaseInput({
        invoice_date: "2026-05-01",
        due_date: "2026-06-01",
      })
    );
    expect(staleRes.flags).toContainEqual(
      expect.objectContaining({
        code: "DATE_ANOMALY",
        severity: "warning",
        message: "Invoice date (01/05/2026) is 7 months old.",
      })
    );

    const freshRes = await validateInvoice(
      makeBaseInput({
        invoice_date: "2026-07-01",
        due_date: "2026-08-01",
      })
    );
    expect(freshRes.flags.some((f) => f.code === "DATE_ANOMALY")).toBe(false);
  });
});
