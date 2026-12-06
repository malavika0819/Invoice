"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileText,
  History,
  Loader2,
  Save,
  ShieldAlert,
  Stamp,
  XCircle,
} from "lucide-react";
import {
  formatDateTimeUK,
  formatDateUK,
  formatGBP,
  formatMoneyNumber,
  getCurrencySymbol,
  parseMoneyInput,
} from "@/lib/format";
import type { AuditLogRecord, InvoiceRecord } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

export function InvoiceReviewCard({
  initialInvoice,
  initialAuditLogs,
  clerkName,
}: {
  initialInvoice: InvoiceRecord;
  initialAuditLogs: AuditLogRecord[];
  clerkName: string;
}) {
  const router = useRouter();
  const [invoice, setInvoice] = useState<InvoiceRecord>(initialInvoice);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>(initialAuditLogs);

  // Editable fields
  const [supplierName, setSupplierName] = useState(initialInvoice.supplier_name);
  const [vatNumber, setVatNumber] = useState(
    initialInvoice.supplier_vat_number ?? ""
  );
  const [billToName, setBillToName] = useState(
    initialInvoice.bill_to_name ?? ""
  );
  const [invoiceNumber, setInvoiceNumber] = useState(
    initialInvoice.invoice_number
  );
  const [invoiceDate, setInvoiceDate] = useState(
    formatDateUK(initialInvoice.invoice_date) === "—"
      ? ""
      : formatDateUK(initialInvoice.invoice_date)
  );
  const [dueDate, setDueDate] = useState(
    initialInvoice.due_date ? formatDateUK(initialInvoice.due_date) : ""
  );
  const [poNumber, setPoNumber] = useState(initialInvoice.po_number ?? "");
  const [currency, setCurrency] = useState(initialInvoice.currency);
  const [subtotal, setSubtotal] = useState(
    formatMoneyNumber(initialInvoice.subtotal)
  );
  const [vatAmount, setVatAmount] = useState(
    formatMoneyNumber(initialInvoice.vat_amount)
  );
  const [discount, setDiscount] = useState(
    formatMoneyNumber(initialInvoice.discount)
  );
  const [totalAmount, setTotalAmount] = useState(
    formatMoneyNumber(initialInvoice.total_amount)
  );

  const [reviewNote, setReviewNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [deciding, setDeciding] = useState<"approved" | "rejected" | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isLocked = invoice.status === "approved";
  const hasFlags = invoice.flags.length > 0;
  const currencySymbol = getCurrencySymbol(currency);

  function handleMoneyBlur(
    raw: string,
    setter: React.Dispatch<React.SetStateAction<string>>
  ) {
    const parsed = parseMoneyInput(raw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      setter(formatMoneyNumber(parsed));
    }
  }

  async function handleSaveEdits(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const parsedSubtotal = subtotal.trim() ? parseMoneyInput(subtotal) : 0;
    const parsedVat = vatAmount.trim() ? parseMoneyInput(vatAmount) : 0;
    const parsedDiscount = discount.trim() ? parseMoneyInput(discount) : 0;
    const parsedTotal = parseMoneyInput(totalAmount);
    if (
      !Number.isFinite(parsedSubtotal) ||
      !Number.isFinite(parsedVat) ||
      !Number.isFinite(parsedDiscount) ||
      !Number.isFinite(parsedTotal)
    ) {
      setError(
        "Please enter valid numeric amounts for Subtotal, Tax, Discount, and Total."
      );
      return;
    }

    setSaving(true);

    try {
      const res = await fetch(`/api/invoices/${invoice.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "edit",
          supplier_name: supplierName,
          supplier_vat_number: vatNumber || null,
          bill_to_name: billToName || null,
          invoice_number: invoiceNumber,
          invoice_date: invoiceDate,
          due_date: dueDate || null,
          po_number: poNumber || null,
          currency,
          subtotal: parsedSubtotal,
          vat_amount: parsedVat,
          discount: parsedDiscount,
          total_amount: parsedTotal,
        }),
      });

      const data = (await res.json()) as {
        invoice?: InvoiceRecord;
        auditLogs?: AuditLogRecord[];
        error?: string;
      };

      if (!res.ok || !data.invoice) {
        setError(data.error || "Failed to save changes.");
        return;
      }

      setInvoice(data.invoice);
      setSubtotal(formatMoneyNumber(data.invoice.subtotal));
      setVatAmount(formatMoneyNumber(data.invoice.vat_amount));
      setDiscount(formatMoneyNumber(data.invoice.discount));
      setTotalAmount(formatMoneyNumber(data.invoice.total_amount));
      if (data.auditLogs) setAuditLogs(data.auditLogs);
      setSuccessMsg("Fields saved and validation rules re-run.");
      router.refresh();
    } catch {
      setError("Network error saving invoice.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDecision(decision: "approved" | "rejected") {
    setError(null);
    setSuccessMsg(null);
    setDeciding(decision);

    try {
      const res = await fetch(`/api/invoices/${invoice.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "decision",
          decision,
          review_note: reviewNote,
        }),
      });

      const data = (await res.json()) as {
        invoice?: InvoiceRecord;
        auditLogs?: AuditLogRecord[];
        error?: string;
      };

      if (!res.ok || !data.invoice) {
        setError(data.error || "Failed to record decision.");
        return;
      }

      setInvoice(data.invoice);
      if (data.auditLogs) setAuditLogs(data.auditLogs);
      setReviewNote("");
      setSuccessMsg(
        decision === "approved"
          ? `Invoice approved by ${clerkName}.`
          : `Invoice rejected by ${clerkName}.`
      );
      router.refresh();
    } catch {
      setError("Network error recording decision.");
    } finally {
      setDeciding(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Queue
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-lg font-semibold text-slate-900">
                {invoice.supplier_name || "Unknown Supplier"} —{" "}
                <span className="font-mono">{invoice.invoice_number || "No #"}</span>
              </h1>
              <StatusBadge status={invoice.status} />
            </div>
            <p className="text-xs text-slate-500">
              File: {invoice.file_name} · Uploaded{" "}
              {formatDateTimeUK(invoice.created_at)}
            </p>
          </div>
        </div>
      </div>

      {/* Verdict Banner */}
      {invoice.status === "duplicate_blocked" && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-rose-900">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div className="space-y-2 text-sm">
              <p className="font-semibold">
                Duplicate Payment Alert — Blocked for Review
              </p>
              <ul className="space-y-1.5 text-xs text-rose-800">
                {invoice.flags.map((flag, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2">
                    <span>• {flag.message}</span>
                    {flag.relatedInvoiceId && (
                      <Link
                        href={`/invoices/${flag.relatedInvoiceId}`}
                        className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 font-medium text-rose-900 underline hover:bg-rose-200"
                      >
                        View existing invoice ({flag.relatedInvoiceNumber})
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {invoice.status === "needs_review" && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="space-y-2 text-sm">
              <p className="font-semibold">Human Review Required</p>
              <ul className="space-y-1 text-xs text-amber-900">
                {invoice.flags.map((flag, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2">
                    <span>• {flag.message}</span>
                    {flag.relatedInvoiceId && (
                      <Link
                        href={`/invoices/${flag.relatedInvoiceId}`}
                        className="inline-flex items-center gap-1 font-medium underline"
                      >
                        View matching invoice ({flag.relatedInvoiceNumber})
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {invoice.status === "safe_to_approve" && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-950">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div className="text-sm">
              <p className="font-semibold">
                Safe to Approve — All Validation &amp; Duplicate Checks Passed
              </p>
              <p className="mt-0.5 text-xs text-emerald-800">
                Tax, PO reference, spend threshold, line-item math, and
                duplicate history are clean. Click <strong>Approve Invoice</strong>{" "}
                below to authorise payment (no auto-approve).
              </p>
            </div>
          </div>
        </div>
      )}

      {invoice.status === "approved" && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sky-950">
          <div className="flex items-start gap-3">
            <Stamp className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
            <div className="text-sm">
              <p className="font-semibold">
                Approved by {invoice.reviewed_by || "System"} on{" "}
                {formatDateTimeUK(invoice.reviewed_at || invoice.created_at)}
              </p>
              {invoice.review_note && (
                <p className="mt-0.5 text-xs text-sky-800">
                  Note: {invoice.review_note}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {invoice.status === "rejected" && (
        <div className="rounded-xl border border-slate-300 bg-slate-100 p-4 text-slate-900">
          <div className="flex items-start gap-3">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-slate-600" />
            <div className="text-sm">
              <p className="font-semibold">
                Rejected by {invoice.reviewed_by || "Clerk"} on{" "}
                {formatDateTimeUK(invoice.reviewed_at)}
              </p>
              {invoice.review_note && (
                <p className="mt-0.5 text-xs text-slate-700">
                  Reason: {invoice.review_note}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Two-Column Detail View */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Document Preview & Line Items */}
        <div className="space-y-6 lg:col-span-6">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Original Document
              </h2>
              {invoice.has_file && (
                <a
                  href={`/api/invoices/${invoice.id}/file`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                >
                  Open in new tab
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            {invoice.has_file && invoice.mime_type === "application/pdf" ? (
              <iframe
                src={`/api/invoices/${invoice.id}/file`}
                title={invoice.file_name}
                className="h-[500px] w-full rounded-lg border border-slate-200 bg-slate-50"
              />
            ) : invoice.has_file &&
              invoice.mime_type?.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/invoices/${invoice.id}/file`}
                alt={invoice.file_name}
                className="max-h-[500px] w-full rounded-lg border border-slate-200 bg-slate-100 object-contain"
              />
            ) : (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-12 text-center">
                <FileText className="h-8 w-8 text-slate-400" />
                <p className="mt-2 text-xs font-medium text-slate-700">
                  No document scan stored
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  This record was imported from the historical paid ledger (
                  {invoice.source}).
                </p>
              </div>
            )}
          </div>

          {/* Line Items */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Extracted Line Items ({invoice.line_items.length})
            </h2>
            {invoice.line_items.length === 0 ? (
              <p className="text-xs text-slate-500">
                No individual line items extracted.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-2">Description</th>
                      <th className="py-2 px-2 text-right">Qty</th>
                      <th className="py-2 px-2 text-right">Unit</th>
                      <th className="py-2 pl-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoice.line_items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-2 text-slate-800">
                          {item.description}
                        </td>
                        <td className="py-2 px-2 text-right text-slate-600">
                          {item.quantity}
                        </td>
                        <td className="py-2 px-2 text-right text-slate-600">
                          {formatGBP(item.unit_price, invoice.currency)}
                        </td>
                        <td className="py-2 pl-2 text-right font-medium text-slate-900">
                          {formatGBP(item.amount, invoice.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right: Editable Fields & Clerk Decision */}
        <div className="space-y-6 lg:col-span-6">
          <form
            onSubmit={handleSaveEdits}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Extracted Invoice Fields
              </h2>
              <span className="text-xs text-slate-500">
                Confidence:{" "}
                <strong className="capitalize">{invoice.confidence}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Supplier Name
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Bill To (Addressed To)
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={billToName}
                  placeholder="Council / recipient name on invoice"
                  onChange={(e) => setBillToName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Invoice Number
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Purchase Order (PO #)
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={poNumber}
                  placeholder="Optional (warning if missing)"
                  onChange={(e) => setPoNumber(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Invoice Date (DD/MM/YYYY)
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={invoiceDate}
                  placeholder="DD/MM/YYYY"
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Due Date (DD/MM/YYYY)
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={dueDate}
                  placeholder="DD/MM/YYYY"
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Supplier VAT Number
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={vatNumber}
                  placeholder="e.g. GB123456789"
                  onChange={(e) => setVatNumber(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Currency
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Subtotal (Net {currencySymbol})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  disabled={isLocked}
                  value={subtotal}
                  onChange={(e) => setSubtotal(e.target.value)}
                  onBlur={() => handleMoneyBlur(subtotal, setSubtotal)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tax ({currencySymbol})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  disabled={isLocked}
                  value={vatAmount}
                  onChange={(e) => setVatAmount(e.target.value)}
                  onBlur={() => handleMoneyBlur(vatAmount, setVatAmount)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Discount ({currencySymbol})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  disabled={isLocked}
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  onBlur={() => handleMoneyBlur(discount, setDiscount)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Total Payable (Gross {currencySymbol})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  disabled={isLocked}
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                  onBlur={() => handleMoneyBlur(totalAmount, setTotalAmount)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-base font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
            </div>

            {!isLocked && (
              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Edits &amp; Re-validate
                </button>
              </div>
            )}
          </form>

          {/* Clerk Decision Box */}
          {!isLocked && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Clerk Decision
                </h2>
                <p className="text-xs text-slate-500">
                  {hasFlags
                    ? "Approving an invoice with warnings or duplicate alerts requires an audit note."
                    : "All checks passed. Click Approve to release for council payment run."}
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Reviewing Clerk (set at sign-in)
                </label>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-800">
                  {clerkName}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Review Note {hasFlags ? "(required for override or rejection)" : "(optional for approval, required for rejection)"}
                </label>
                <textarea
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder={
                    hasFlags
                      ? "e.g. Confirmed with Highways Dept; PO-45102 issued retrospectively."
                      : "Optional payment batch note..."
                  }
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}

              {successMsg && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                  {successMsg}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={deciding !== null}
                  onClick={() => handleDecision("approved")}
                  className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50 cursor-pointer ${
                    invoice.status === "duplicate_blocked"
                      ? "bg-amber-600 hover:bg-amber-700"
                      : "bg-emerald-600 hover:bg-emerald-700"
                  }`}
                >
                  {deciding === "approved" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {hasFlags ? "Approve with Override" : "Approve Invoice"}
                </button>

                <button
                  type="button"
                  disabled={deciding !== null}
                  onClick={() => handleDecision("rejected")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                >
                  {deciding === "rejected" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <XCircle className="h-4 w-4" />
                  )}
                  Reject
                </button>
              </div>
            </div>
          )}

          {/* Audit Log */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-semibold text-slate-900">
                Audit Trail
              </h2>
            </div>

            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No audit entries yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {auditLogs.map((log) => (
                  <li
                    key={log.id}
                    className="border-l-2 border-slate-200 pl-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 capitalize">
                        {log.action} · {log.actor}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {formatDateTimeUK(log.created_at)}
                      </span>
                    </div>
                    {log.note && (
                      <p className="mt-0.5 text-slate-600">{log.note}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
