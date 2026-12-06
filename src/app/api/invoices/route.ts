export const maxDuration = 60;
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  ensureDb,
  getInvoiceById,
  getInvoiceCounts,
  insertAuditLog,
  listInvoices,
} from "@/lib/db";
import {
  normalizeInvoiceNumber,
  normalizeSupplierName,
  normalizeVatNumber,
} from "@/lib/format";
import { extractInvoiceWithGemini } from "@/lib/gemini";
import { validateInvoice } from "@/lib/validate";

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB (fits Vercel serverless body limits)

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") ?? "all";
  const query = searchParams.get("q") ?? "";

  const [invoices, counts] = await Promise.all([
    listInvoices({ status, query }),
    getInvoiceCounts(),
  ]);

  return NextResponse.json({ invoices, counts });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a PDF or image file." },
        { status: 400 }
      );
    }

    const mimeType =
      file.type === "image/jpg" ? "image/jpeg" : file.type || inferMimeType(file.name);

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        {
          error:
            "Unsupported file type. Upload a PDF, PNG, JPEG, or WebP invoice.",
        },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "File must be between 1 byte and 4 MB." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const fileHash = crypto.createHash("sha256").update(buffer).digest("hex");

    const extracted = await extractInvoiceWithGemini(buffer, mimeType);
    const validation = await validateInvoice({
      file_hash: fileHash,
      supplier_name: extracted.supplier_name,
      supplier_vat_number: extracted.supplier_vat_number,
      bill_to_name: extracted.bill_to_name,
      invoice_number: extracted.invoice_number,
      invoice_date: extracted.invoice_date,
      due_date: extracted.due_date,
      po_number: extracted.po_number,
      currency: extracted.currency,
      subtotal: extracted.subtotal,
      vat_amount: extracted.vat_amount,
      discount: extracted.discount,
      total_amount: extracted.total_amount,
      line_items: extracted.line_items,
      confidence: extracted.confidence,
      extraction_notes: extracted.extraction_notes,
    });

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const db = await ensureDb();

    await db.execute({
      sql: `
        INSERT INTO invoices (
          id, file_name, file_hash, mime_type, file_data,
          supplier_name, normalized_supplier, supplier_vat_number, bill_to_name, normalized_vat,
          invoice_number, normalized_invoice_number, invoice_date, due_date, po_number,
          currency, subtotal, vat_amount, discount, total_amount, line_items_json,
          confidence, extraction_notes, status, flags_json, source,
          reviewed_by, review_note, reviewed_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'upload', NULL, NULL, NULL, ?)
      `,
      args: [
        id,
        file.name,
        fileHash,
        mimeType,
        buffer.toString("base64"),
        extracted.supplier_name,
        normalizeSupplierName(extracted.supplier_name),
        extracted.supplier_vat_number,
        extracted.bill_to_name,
        normalizeVatNumber(extracted.supplier_vat_number),
        extracted.invoice_number,
        normalizeInvoiceNumber(extracted.invoice_number),
        extracted.invoice_date,
        extracted.due_date,
        extracted.po_number,
        extracted.currency,
        extracted.subtotal,
        extracted.vat_amount,
        extracted.discount,
        extracted.total_amount,
        JSON.stringify(extracted.line_items),
        extracted.confidence,
        extracted.extraction_notes,
        validation.status,
        JSON.stringify(validation.flags),
        now,
      ],
    });

    await insertAuditLog({
      invoice_id: id,
      action: "uploaded",
      actor: session.clerkName,
      note:
        validation.flags.length === 0
          ? "Extracted cleanly — marked Safe to Approve (awaiting clerk confirmation)."
          : `Extracted with ${validation.flags.length} flag(s) — marked ${validation.status.replaceAll("_", " ")}.`,
    });

    const created = await getInvoiceById(id);
    return NextResponse.json({ invoice: created }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to process invoice.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function inferMimeType(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return "";
}
