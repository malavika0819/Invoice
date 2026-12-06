import { getNonRejectedInvoices } from "./db";
import {
  formatDateUK,
  formatGBP,
  getCouncilName,
  getCurrencySymbol,
  getReviewThresholdGBP,
  normalizeDateToISO,
  normalizeInvoiceNumber,
  normalizeSupplierName,
  normalizeVatNumber,
} from "./format";
import type { InvoiceStatus, LineItem, ValidationFlag } from "./types";

export interface ValidatableInvoiceInput {
  id?: string;
  file_hash: string;
  supplier_name: string;
  supplier_vat_number: string | null;
  bill_to_name?: string | null;
  invoice_number: string;
  invoice_date: string;
  due_date: string | null;
  po_number: string | null;
  currency: string;
  subtotal: number;
  vat_amount: number;
  discount?: number;
  total_amount: number;
  line_items: LineItem[];
  confidence: "high" | "medium" | "low";
  extraction_notes: string | null;
}

export async function validateInvoice(input: ValidatableInvoiceInput): Promise<{
  status: Extract<
    InvoiceStatus,
    "safe_to_approve" | "needs_review" | "duplicate_blocked"
  >;
  flags: ValidationFlag[];
}> {
  const flags: ValidationFlag[] = [];
  const threshold = getReviewThresholdGBP();

  const normSupplier = normalizeSupplierName(input.supplier_name);
  const normInv = normalizeInvoiceNumber(input.invoice_number);
  const normVat = normalizeVatNumber(input.supplier_vat_number);
  const invoiceDateISO = normalizeDateToISO(input.invoice_date);
  const dueDateISO = normalizeDateToISO(input.due_date);
  const curr = (input.currency || "GBP").toUpperCase();
  const discount = input.discount ?? 0;

  // 1. Duplicate checks against all non-rejected invoices
  const existing = await getNonRejectedInvoices(input.id);

  // 1a. Exact file re-upload (only check real hashes, skip empty)
  if (input.file_hash) {
    const sameFile = existing.find((row) => row.file_hash === input.file_hash);
    if (sameFile) {
      flags.push({
        code: "DUPLICATE_FILE",
        severity: "blocker",
        message: `Exact same document was already uploaded (${sameFile.supplier_name}, Invoice ${sameFile.invoice_number}, status: ${sameFile.status.replaceAll("_", " ")}).`,
        relatedInvoiceId: sameFile.id,
        relatedInvoiceNumber: sameFile.invoice_number,
        relatedSupplierName: sameFile.supplier_name,
        relatedStatus: sameFile.status,
        relatedDate: sameFile.invoice_date,
      });
    }
  }

  // 1b. Same supplier (name or VAT number) + same invoice number
  if (normInv && (normSupplier || normVat)) {
    const exactMatch = existing.find((row) => {
      if (row.normalized_invoice_number !== normInv) return false;
      const supplierMatch =
        Boolean(normSupplier) && row.normalized_supplier === normSupplier;
      const vatMatch =
        Boolean(normVat) &&
        Boolean(row.normalized_vat) &&
        row.normalized_vat === normVat;
      return supplierMatch || vatMatch;
    });

    if (exactMatch && !flags.some((f) => f.relatedInvoiceId === exactMatch.id)) {
      const priorLabel =
        exactMatch.status === "approved"
          ? "ALREADY APPROVED / PAID"
          : `already in system (${exactMatch.status.replaceAll("_", " ")})`;
      flags.push({
        code: "DUPLICATE_INVOICE_NUMBER",
        severity: "blocker",
        message: `Potential double payment: Invoice ${exactMatch.invoice_number} from ${exactMatch.supplier_name} (${formatGBP(exactMatch.total_amount, exactMatch.currency)}, dated ${formatDateUK(exactMatch.invoice_date)}) is ${priorLabel}.`,
        relatedInvoiceId: exactMatch.id,
        relatedInvoiceNumber: exactMatch.invoice_number,
        relatedSupplierName: exactMatch.supplier_name,
        relatedStatus: exactMatch.status,
        relatedDate: exactMatch.invoice_date,
      });
    }
  }

  // 1c. Fuzzy duplicate: same supplier + exact total within ±7 days (different/missing invoice #)
  if (normSupplier && input.total_amount > 0 && invoiceDateISO) {
    const inputTime = Date.parse(`${invoiceDateISO}T00:00:00Z`);
    const fuzzyMatch = existing.find((row) => {
      if (row.normalized_supplier !== normSupplier) return false;
      if (Math.abs(row.total_amount - input.total_amount) > 0.01) return false;
      const rowISO = normalizeDateToISO(row.invoice_date);
      if (!rowISO) return false;
      const rowTime = Date.parse(`${rowISO}T00:00:00Z`);
      const diffDays = Math.abs(inputTime - rowTime) / (1000 * 60 * 60 * 24);
      return diffDays <= 7;
    });

    if (
      fuzzyMatch &&
      !flags.some((f) => f.relatedInvoiceId === fuzzyMatch.id)
    ) {
      flags.push({
        code: "SUSPECTED_DUPLICATE",
        severity: "warning",
        message: `Possible duplicate amount: ${fuzzyMatch.supplier_name} has another invoice (${fuzzyMatch.invoice_number}) for ${formatGBP(fuzzyMatch.total_amount, fuzzyMatch.currency)} dated ${formatDateUK(fuzzyMatch.invoice_date)}.`,
        relatedInvoiceId: fuzzyMatch.id,
        relatedInvoiceNumber: fuzzyMatch.invoice_number,
        relatedSupplierName: fuzzyMatch.supplier_name,
        relatedStatus: fuzzyMatch.status,
        relatedDate: fuzzyMatch.invoice_date,
      });
    }
  }

  // 2. Completeness checks
  const missingFields: string[] = [];
  if (!input.supplier_name.trim()) missingFields.push("Supplier name");
  if (!input.invoice_number.trim()) missingFields.push("Invoice number");
  if (!invoiceDateISO) missingFields.push("Valid invoice date");
  if (!(input.total_amount > 0)) {
    missingFields.push(`Total amount > ${getCurrencySymbol(curr)}0.00`);
  }

  if (missingFields.length > 0) {
    flags.push({
      code: "MISSING_REQUIRED_FIELDS",
      severity: "warning",
      message: `Missing or invalid required fields: ${missingFields.join(", ")}.`,
    });
  }

  // 3. Missing PO Number (warning, not blocker)
  if (!input.po_number || !input.po_number.trim()) {
    flags.push({
      code: "MISSING_PO_NUMBER",
      severity: "warning",
      message:
        "No Purchase Order (PO) number found. Confirm departmental authorisation before approving.",
    });
  }

  // 4. Confidence / OCR legibility
  if (input.confidence !== "high") {
    flags.push({
      code: "LOW_CONFIDENCE",
      severity: "warning",
      message: `Extraction confidence is ${input.confidence}${input.extraction_notes ? ` (${input.extraction_notes})` : ""}. Verify values against the original document.`,
    });
  }

  // 4b. Bill-to recipient check against configured council name
  const councilName = getCouncilName();
  const billTo = input.bill_to_name?.trim() || "";
  if (councilName) {
    if (!billTo) {
      flags.push({
        code: "BILL_TO_MISSING",
        severity: "warning",
        message: "Could not read who this invoice is addressed to",
      });
    } else {
      const normBillTo = billTo.toLowerCase().replace(/\s+/g, " ");
      const normCouncil = councilName.toLowerCase().replace(/\s+/g, " ");
      if (!normBillTo.includes(normCouncil)) {
        flags.push({
          code: "BILL_TO_MISMATCH",
          severity: "warning",
          message: `Invoice is addressed to ${billTo}, not the council`,
        });
      }
    }
  }

  // 5. Currency check (Council expects GBP)
  if (curr !== "GBP") {
    flags.push({
      code: "NON_GBP_CURRENCY",
      severity: "warning",
      message: `Invoice currency is ${curr}, not GBP. Confirm FX conversion & approval.`,
    });
  }

  // 6. Configurable spend review threshold (GBP only)
  if (curr === "GBP" && input.total_amount > threshold) {
    flags.push({
      code: "ABOVE_REVIEW_THRESHOLD",
      severity: "warning",
      message: `Total ${formatGBP(input.total_amount, curr)} exceeds council review threshold of ${formatGBP(threshold)}.`,
    });
  }

  // 7. Arithmetic & UK VAT checks
  if (input.subtotal > 0 || input.vat_amount > 0 || discount > 0) {
    const expectedTotal = round2(input.subtotal + input.vat_amount - discount);
    if (Math.abs(expectedTotal - input.total_amount) > 0.02) {
      const discountPart =
        discount > 0 ? ` - Discount (${formatGBP(discount, curr)})` : "";
      flags.push({
        code: "TOTAL_MISMATCH",
        severity: "warning",
        message: `Subtotal (${formatGBP(input.subtotal, curr)}) + Tax (${formatGBP(input.vat_amount, curr)})${discountPart} = ${formatGBP(expectedTotal, curr)}, which differs from Total (${formatGBP(input.total_amount, curr)}).`,
      });
    }

    if (curr === "GBP" && input.subtotal > 0 && input.vat_amount > 0) {
      const expected20 = round2(input.subtotal * 0.2);
      const expected5 = round2(input.subtotal * 0.05);
      const matchesStandard = Math.abs(input.vat_amount - expected20) <= 0.1;
      const matchesReduced = Math.abs(input.vat_amount - expected5) <= 0.1;
      if (!matchesStandard && !matchesReduced) {
        const pct = ((input.vat_amount / input.subtotal) * 100).toFixed(1);
        flags.push({
          code: "UNUSUAL_VAT_RATE",
          severity: "warning",
          message: `VAT is ${pct}% of subtotal (${formatGBP(input.vat_amount, curr)} on ${formatGBP(input.subtotal, curr)}), which does not match standard UK VAT (20% or 5%). Check for mixed-rate items or OCR typo.`,
        });
      }
    }
  }

  // 8. Line items sum check
  if (input.line_items.length > 0) {
    const lineSum = round2(
      input.line_items.reduce((acc, item) => acc + (Number(item.amount) || 0), 0)
    );
    const compareTarget =
      input.subtotal > 0 ? input.subtotal : input.total_amount;
    if (Math.abs(lineSum - compareTarget) > 0.05) {
      flags.push({
        code: "LINE_ITEMS_MISMATCH",
        severity: "warning",
        message: `Line items sum to ${formatGBP(lineSum, curr)}, which differs from ${input.subtotal > 0 ? "subtotal" : "total"} (${formatGBP(compareTarget, curr)}).`,
      });
    }
  }

  // 9. Date sanity
  if (invoiceDateISO) {
    const invTime = Date.parse(`${invoiceDateISO}T00:00:00Z`);
    const now = Date.now();
    const oneDayMs = 1000 * 60 * 60 * 24;
    if (invTime > now + 2 * oneDayMs) {
      flags.push({
        code: "DATE_ANOMALY",
        severity: "warning",
        message: `Invoice date (${formatDateUK(invoiceDateISO)}) is in the future.`,
      });
    } else if (now - invTime > 180 * oneDayMs) {
      const ageMonths = getAgeInMonths(invTime, now);
      flags.push({
        code: "DATE_ANOMALY",
        severity: "warning",
        message: `Invoice date (${formatDateUK(invoiceDateISO)}) is ${ageMonths} months old.`,
      });
    }

    if (dueDateISO) {
      const dueTime = Date.parse(`${dueDateISO}T00:00:00Z`);
      if (dueTime < invTime) {
        flags.push({
          code: "DATE_ANOMALY",
          severity: "warning",
          message: `Due date (${formatDateUK(dueDateISO)}) is earlier than invoice date (${formatDateUK(invoiceDateISO)}).`,
        });
      }
    }
  }

  // Determine status (never auto-approve!)
  const hasBlocker = flags.some((f) => f.severity === "blocker");
  if (hasBlocker) {
    return { status: "duplicate_blocked", flags };
  }
  if (flags.length > 0) {
    return { status: "needs_review", flags };
  }
  return { status: "safe_to_approve", flags: [] };
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function getAgeInMonths(fromTimeMs: number, toTimeMs: number): number {
  const from = new Date(fromTimeMs);
  const to = new Date(toTimeMs);
  let months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth());
  if (to.getUTCDate() < from.getUTCDate()) {
    months -= 1;
  }
  return Math.max(0, months);
}
