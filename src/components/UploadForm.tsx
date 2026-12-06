"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, FileUp, Loader2 } from "lucide-react";

export function UploadForm({ clerkName }: { clerkName: string }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("Please select a PDF or scanned image invoice.");
      return;
    }

    setError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/invoices", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as {
        invoice?: { id: string };
        error?: string;
      };

      if (!res.ok || !data.invoice) {
        setError(data.error || "Failed to extract invoice.");
        setUploading(false);
        return;
      }

      router.push(`/invoices/${data.invoice.id}`);
      router.refresh();
    } catch {
      setError("Network error uploading invoice.");
      setUploading(false);
    }
  }

  function handleDrop(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      setFile(dropped);
      setError(null);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">
          Upload Supplier Invoice
        </h1>
        <p className="text-sm text-slate-600">
          Upload a PDF or scanned image (PNG, JPEG, WebP up to 4 MB). Gemini
          extracts the fields and checks UK VAT, PO reference, spend limits, and
          duplicate payments.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
      >
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
            dragActive
              ? "border-slate-900 bg-slate-50"
              : "border-slate-300 hover:border-slate-400 hover:bg-slate-50/50"
          }`}
        >
          <input
            type="file"
            accept=".pdf,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setError(null);
            }}
          />

          {file ? (
            <div className="flex flex-col items-center gap-2">
              <FileText className="h-9 w-9 text-slate-800" />
              <p className="text-sm font-medium text-slate-900">{file.name}</p>
              <p className="text-xs text-slate-500">
                {(file.size / 1024).toFixed(1)} KB · Click or drop to replace
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <FileUp className="h-9 w-9 text-slate-400" />
              <p className="text-sm font-medium text-slate-700">
                Drop invoice PDF or image here, or click to browse
              </p>
              <p className="text-xs text-slate-500">
                Supports PDF, PNG, JPG, WebP (max 4 MB)
              </p>
            </div>
          )}
        </label>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-slate-500">
            Uploaded as clerk: <strong>{clerkName}</strong>
          </span>
          <button
            type="submit"
            disabled={uploading || !file}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Extracting &amp; Validating...
              </>
            ) : (
              <>
                <FileUp className="h-4 w-4" />
                Extract &amp; Check Invoice
              </>
            )}
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 space-y-1.5">
        <p className="font-semibold text-slate-800">
          Pre-seeded Paid Ledger (for &ldquo;Paid Twice&rdquo; duplicate demo)
        </p>
        <p>
          Uploading an invoice matching any of these already-paid records will
          immediately trigger a <strong>Duplicate Blocked</strong> alert:
        </p>
        <ul className="list-disc pl-5 space-y-0.5 font-mono text-[11px] text-slate-700">
          <li>Thames Valley Civil Works Ltd · INV-2026-0142 · £1,440.00</li>
          <li>Oakwood Grounds Maintenance · OGM-8831 · £780.00</li>
          <li>Apex Stationery &amp; Print UK · ASP-4409 · £312.00</li>
        </ul>
      </div>
    </div>
  );
}
