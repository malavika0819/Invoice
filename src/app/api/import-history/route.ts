import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { parseCsvRows, parseMoney } from "@/lib/csv";
import { ensureDb, getNonRejectedInvoices, insertAuditLog } from "@/lib/db";
import {
  normalizeDateToISO,
  normalizeInvoiceNumber,
  normalizeSupplierName,
  normalizeVatNumber,
} from "@/lib/format";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const contentType = req.headers.get("content-type") || "";
    let csvText = "";
    let fileName = "historical-import.csv";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "Please attach a CSV file." },
          { status: 400 }
        );
      }
      fileName = file.name || fileName;
      csvText = await file.text();
    } else {
      const body = (await req.json()) as { csvText?: string; fileName?: string };
      csvText = body.csvText ?? "";
      fileName = body.fileName || fileName;
    }

    const rows = parseCsvRows(csvText);
    if (rows.length < 2) {
      return NextResponse.json(
        { error: "CSV must include a header row and at least one invoice row." },
        { status: 400 }
      );
    }

    const headers = rows[0].map((h) =>
      h.toLowerCase().replace(/[^a-z0-9]/g, "_")
    );

    const findCol = (...candidates: string[]) =>
      headers.findIndex((h) => candidates.includes(h));

    const colSupplier = findCol("supplier_name", "supplier", "vendor");
    const colInvoiceNo = findCol(
      "invoice_number",
      "invoice_no",
      "inv_no",
      "reference"
    );
    const colDate = findCol("invoice_date", "date", "issue_date");
    const colTotal = findCol("total_amount", "total", "gross_amount", "amount");
    const colSubtotal = findCol("subtotal", "net_amount", "net");
    const colVat = findCol("vat_amount", "vat", "tax");
    const colPo = findCol("po_number", "po", "order_ref");
    const colVatNo = findCol("supplier_vat_number", "vat_number", "vat_reg");

    if (
      colSupplier === -1 ||
      colInvoiceNo === -1 ||
      colDate === -1 ||
      colTotal === -1
    ) {
      return NextResponse.json(
        {
          error:
            "CSV must contain columns: supplier_name, invoice_number, invoice_date, total_amount.",
        },
        { status: 400 }
      );
    }

    const db = await ensureDb();
    const existing = await getNonRejectedInvoices();
    const existingKeys = new Set(
      existing.map(
        (r) => `${r.normalized_supplier}::${r.normalized_invoice_number}`
      )
    );

    let importedCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];
    const now = new Date().toISOString();

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const supplier = (r[colSupplier] ?? "").trim();
      const invoiceNo = (r[colInvoiceNo] ?? "").trim();
      const rawDate = (r[colDate] ?? "").trim();
      const isoDate = normalizeDateToISO(rawDate);
      const total = parseMoney(r[colTotal]);

      if (!supplier || !invoiceNo || !isoDate || !(total > 0)) {
        errors.push(
          `Row ${i + 1}: invalid or missing supplier, invoice number, date (${rawDate}), or total.`
        );
        continue;
      }

      const normSupplier = normalizeSupplierName(supplier);
      const normInv = normalizeInvoiceNumber(invoiceNo);
      const key = `${normSupplier}::${normInv}`;

      if (existingKeys.has(key)) {
        skippedCount++;
        continue;
      }

      const vatAmount =
        colVat !== -1 && Number.isFinite(parseMoney(r[colVat]))
          ? parseMoney(r[colVat])
          : 0;
      const subtotal =
        colSubtotal !== -1 && Number.isFinite(parseMoney(r[colSubtotal]))
          ? parseMoney(r[colSubtotal])
          : Math.round((total - vatAmount) * 100) / 100;
      const poNumber = colPo !== -1 ? (r[colPo] ?? "").trim() || null : null;
      const vatNumber =
        colVatNo !== -1 ? (r[colVatNo] ?? "").trim() || null : null;

      const id = crypto.randomUUID();
      const syntheticHash = crypto
        .createHash("sha256")
        .update(`csv:${normSupplier}:${normInv}:${isoDate}:${total}`)
        .digest("hex");

      await db.execute({
        sql: `
          INSERT INTO invoices (
            id, file_name, file_hash, mime_type, file_data,
            supplier_name, normalized_supplier, supplier_vat_number, normalized_vat,
            invoice_number, normalized_invoice_number, invoice_date, due_date, po_number,
            currency, subtotal, vat_amount, total_amount, line_items_json,
            confidence, extraction_notes, status, flags_json, source,
            reviewed_by, review_note, reviewed_at, created_at
          ) VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'GBP', ?, ?, ?, '[]', 'high', NULL, 'approved', '[]', 'csv_import', ?, ?, ?, ?)
        `,
        args: [
          id,
          fileName,
          syntheticHash,
          supplier,
          normSupplier,
          vatNumber,
          normalizeVatNumber(vatNumber),
          invoiceNo,
          normInv,
          isoDate,
          poNumber,
          subtotal,
          vatAmount,
          total,
          session.clerkName,
          `Imported from ${fileName} as historically paid`,
          now,
          now,
        ],
      });

      await insertAuditLog({
        invoice_id: id,
        action: "imported",
        actor: session.clerkName,
        note: `Imported from historical paid CSV (${fileName}).`,
      });

      existingKeys.add(key);
      importedCount++;
    }

    return NextResponse.json({
      importedCount,
      skippedCount,
      errors,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to import CSV.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
