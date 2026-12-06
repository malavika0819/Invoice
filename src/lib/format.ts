import type { InvoiceStatus } from "./types";

export function getCurrencySymbol(currency = "GBP"): string {
  const code = (currency || "GBP").trim().toUpperCase();
  if (!code) return "£";
  try {
    const parts = new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0);
    return parts.find((p) => p.type === "currency")?.value || code;
  } catch {
    return code;
  }
}

export function formatMoneyNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function parseMoneyInput(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return NaN;
  const cleaned = trimmed.replace(/[£$€¥₹,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return NaN;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

export function formatGBP(amount: number, currency = "GBP"): string {
  const code = (currency || "GBP").trim().toUpperCase() || "GBP";
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${getCurrencySymbol(code)}${formatMoneyNumber(amount)}`;
  }
}

/**
 * Formats an ISO date (YYYY-MM-DD) or timestamp to UK DD/MM/YYYY.
 */
export function formatDateUK(value: string | null | undefined): string {
  if (!value) return "—";
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateTimeUK(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Parses either YYYY-MM-DD or DD/MM/YYYY into YYYY-MM-DD. Returns "" if invalid.
 */
export function normalizeDateToISO(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (isValidCalendarDate(y, m, d)) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  const uk = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(trimmed);
  if (uk) {
    const d = Number(uk[1]);
    const m = Number(uk[2]);
    const y = Number(uk[3]);
    if (isValidCalendarDate(y, m, d)) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  return "";
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function normalizeSupplierName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(limited|ltd|plc|llp|inc|co|uk)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

export function normalizeInvoiceNumber(invNo: string): string {
  return invNo.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function normalizeVatNumber(vat: string | null | undefined): string {
  if (!vat) return "";
  return vat.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function getStatusLabel(status: InvoiceStatus): string {
  switch (status) {
    case "safe_to_approve":
      return "Safe to Approve";
    case "needs_review":
      return "Needs Review";
    case "duplicate_blocked":
      return "Duplicate Blocked";
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
  }
}

export function getReviewThresholdGBP(): number {
  const raw = process.env.REVIEW_THRESHOLD_GBP;
  const parsed = raw ? Number(raw) : 5000;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5000;
}

export function getCouncilName(): string {
  return (process.env.COUNCIL_NAME ?? "").trim();
}
