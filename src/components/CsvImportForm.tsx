"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Download, Loader2, TableProperties, Upload } from "lucide-react";

const SAMPLE_CSV = `supplier_name,invoice_number,invoice_date,total_amount,subtotal,vat_amount,po_number,supplier_vat_number
Midland Fleet Repairs Ltd,MFR-2026-310,12/10/2026,2160.00,1800.00,360.00,PO-44750,GB601928374
Bramley Highways Supplies,BHS-99104,22/10/2026,954.00,795.00,159.00,PO-44802,GB559102938
Severn IT Services Ltd,SIT-2026-088,02/11/2026,4200.00,3500.00,700.00,PO-44991,GB338471920`;

export function CsvImportForm({ clerkName }: { clerkName: string }) {
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState("historical-paid.csv");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    importedCount: number;
    skippedCount: number;
    errors: string[];
  } | null>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    setCsvText(text);
    setResult(null);
    setError(null);
  }

  function handleDownloadSample() {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample-paid-invoices.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!csvText.trim()) {
      setError("Please upload a CSV file or load the sample CSV first.");
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch("/api/import-history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText, fileName }),
      });

      const data = (await res.json()) as {
        importedCount?: number;
        skippedCount?: number;
        errors?: string[];
        error?: string;
      };

      if (!res.ok) {
        setError(data.error || "Import failed.");
        return;
      }

      setResult({
        importedCount: data.importedCount ?? 0,
        skippedCount: data.skippedCount ?? 0,
        errors: data.errors ?? [],
      });
    } catch {
      setError("Network error while importing CSV.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">
          Import Historically Paid Invoices (CSV)
        </h1>
        <p className="text-sm text-slate-600">
          Load past paid ledger records so duplicate detection blocks any
          re-submitted supplier invoice from before this tool went live.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Upload className="h-3.5 w-3.5" />
            Choose CSV File
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={handleFileSelect}
            />
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCsvText(SAMPLE_CSV);
                setFileName("sample-paid-invoices.csv");
                setResult(null);
                setError(null);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Load Sample CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadSample}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Download Sample
            </button>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            CSV Contents (required columns: <code>supplier_name</code>,{" "}
            <code>invoice_number</code>, <code>invoice_date</code>,{" "}
            <code>total_amount</code>)
          </label>
          <textarea
            rows={8}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="supplier_name,invoice_number,invoice_date,total_amount,po_number"
            className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
          />
          <p className="mt-1 text-xs text-slate-500">
            Accepts UK <code>DD/MM/YYYY</code> or ISO <code>YYYY-MM-DD</code>{" "}
            dates, and optional <code>£</code> symbols. Existing records are
            safely skipped.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        {result && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4" />
              CSV Import Complete
            </div>
            <p>
              Imported <strong>{result.importedCount}</strong> historical paid
              invoice(s); skipped <strong>{result.skippedCount}</strong>{" "}
              already-recorded invoice(s).
            </p>
            {result.errors.length > 0 && (
              <ul className="list-disc pl-5 text-amber-800">
                {result.errors.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            )}
            <div className="pt-1">
              <Link href="/" className="font-medium underline">
                Return to Review Queue →
              </Link>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-slate-500">
            Importing as clerk: <strong>{clerkName}</strong>
          </span>
          <button
            type="submit"
            disabled={loading || !csvText.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Importing...
              </>
            ) : (
              <>
                <TableProperties className="h-4 w-4" />
                Import Paid Invoices
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
