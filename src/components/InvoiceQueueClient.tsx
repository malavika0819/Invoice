"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Search,
  ShieldAlert,
  Stamp,
} from "lucide-react";
import { formatDateUK, formatGBP } from "@/lib/format";
import type { InvoiceRecord, InvoiceStatus } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

type FilterTab = "all" | InvoiceStatus;

export function InvoiceQueueClient({
  initialInvoices,
  counts,
  reviewThresholdGBP,
}: {
  initialInvoices: InvoiceRecord[];
  counts: Record<string, number>;
  reviewThresholdGBP: number;
}) {
  const [statusFilter, setStatusFilter] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialInvoices.filter((inv) => {
      if (statusFilter !== "all" && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.supplier_name.toLowerCase().includes(q) ||
        inv.invoice_number.toLowerCase().includes(q) ||
        (inv.po_number || "").toLowerCase().includes(q)
      );
    });
  }, [initialInvoices, statusFilter, search]);

  const summaryCards: {
    key: FilterTab;
    label: string;
    count: number;
    icon: React.ReactNode;
    accent: string;
  }[] = [
    {
      key: "safe_to_approve",
      label: "Safe to Approve",
      count: counts.safe_to_approve ?? 0,
      icon: <CheckCircle2 className="h-4 w-4 text-emerald-600" />,
      accent: "border-emerald-200 bg-emerald-50/40",
    },
    {
      key: "needs_review",
      label: "Needs Review",
      count: counts.needs_review ?? 0,
      icon: <AlertTriangle className="h-4 w-4 text-amber-600" />,
      accent: "border-amber-200 bg-amber-50/40",
    },
    {
      key: "duplicate_blocked",
      label: "Duplicate Blocked",
      count: counts.duplicate_blocked ?? 0,
      icon: <ShieldAlert className="h-4 w-4 text-rose-600" />,
      accent: "border-rose-200 bg-rose-50/40",
    },
    {
      key: "approved",
      label: "Approved / Paid",
      count: counts.approved ?? 0,
      icon: <Stamp className="h-4 w-4 text-sky-600" />,
      accent: "border-sky-200 bg-sky-50/40",
    },
  ];

  const tabs: { key: FilterTab; label: string }[] = [
    { key: "all", label: `All (${counts.all ?? 0})` },
    { key: "safe_to_approve", label: `Safe (${counts.safe_to_approve ?? 0})` },
    { key: "needs_review", label: `Needs Review (${counts.needs_review ?? 0})` },
    {
      key: "duplicate_blocked",
      label: `Duplicates (${counts.duplicate_blocked ?? 0})`,
    },
    { key: "approved", label: `Approved (${counts.approved ?? 0})` },
    { key: "rejected", label: `Rejected (${counts.rejected ?? 0})` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Invoice Review Queue
          </h1>
          <p className="text-sm text-slate-600">
            UK GBP (£) · DD/MM/YYYY · Review threshold:{" "}
            <strong>{formatGBP(reviewThresholdGBP)}</strong> · Manual clerk
            sign-off required on all invoices
          </p>
        </div>

        <Link
          href="/upload"
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-slate-800"
        >
          <FileUp className="h-4 w-4" />
          Upload Invoice
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {summaryCards.map((card) => {
          const active = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() =>
                setStatusFilter(active ? "all" : card.key)
              }
              className={`rounded-xl border p-4 text-left transition cursor-pointer ${
                active
                  ? "ring-2 ring-slate-900 " + card.accent
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">
                  {card.label}
                </span>
                {card.icon}
              </div>
              <p className="mt-2 text-2xl font-semibold text-slate-900">
                {card.count}
              </p>
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex flex-wrap items-center gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                  statusFilter === tab.key
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search supplier, invoice #, PO..."
              className="w-full rounded-lg border border-slate-200 py-1.5 pr-3 pl-9 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">PO #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No invoices match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => {
                  const primaryFlag = inv.flags[0]?.message;
                  const sourceNote =
                    inv.source === "seed"
                      ? "Seeded paid ledger record"
                      : inv.source === "csv_import"
                        ? "Imported paid ledger record"
                        : inv.status === "safe_to_approve"
                          ? "All checks passed — ready for clerk approval"
                          : inv.review_note || "—";

                  return (
                    <tr
                      key={inv.id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <Link
                          href={`/invoices/${inv.id}`}
                          className="hover:underline"
                        >
                          {inv.supplier_name || "(Missing supplier)"}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        <Link
                          href={`/invoices/${inv.id}`}
                          className="hover:underline"
                        >
                          {inv.invoice_number || "—"}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {inv.po_number || (
                          <span className="text-amber-700">Missing</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {formatDateUK(inv.invoice_date)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-900 whitespace-nowrap">
                        {formatGBP(inv.total_amount, inv.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={inv.status} />
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-600">
                        <Link
                          href={`/invoices/${inv.id}`}
                          title={primaryFlag || sourceNote}
                          className="block truncate hover:text-slate-900"
                        >
                          {primaryFlag || sourceNote}
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
