import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import {
  ensureDb,
  getAuditLogs,
  getInvoiceById,
  insertAuditLog,
} from "@/lib/db";
import {
  normalizeDateToISO,
  normalizeInvoiceNumber,
  normalizeSupplierName,
  normalizeVatNumber,
} from "@/lib/format";
import { validateInvoice } from "@/lib/validate";

const EditPayloadSchema = z.object({
  mode: z.literal("edit"),
  supplier_name: z.string().trim().min(1, "Supplier name is required"),
  supplier_vat_number: z.string().trim().nullable().optional(),
  bill_to_name: z.string().trim().nullable().optional(),
  invoice_number: z.string().trim().min(1, "Invoice number is required"),
  invoice_date: z.string().trim().min(1, "Invoice date is required"),
  due_date: z.string().trim().nullable().optional(),
  po_number: z.string().trim().nullable().optional(),
  currency: z.string().trim().min(3).max(3).default("GBP"),
  subtotal: z.number().finite().nonnegative(),
  vat_amount: z.number().finite().nonnegative(),
  discount: z.number().finite().nonnegative().optional(),
  total_amount: z.number().finite().positive("Total must be greater than zero"),
});

const DecisionPayloadSchema = z.object({
  mode: z.literal("decision"),
  decision: z.enum(["approved", "rejected"]),
  review_note: z.string().trim().optional(),
});

const PatchSchema = z.discriminatedUnion("mode", [
  EditPayloadSchema,
  DecisionPayloadSchema,
]);

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const [invoice, auditLogs] = await Promise.all([
    getInvoiceById(id),
    getAuditLogs(id),
  ]);

  if (!invoice) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }

  return NextResponse.json({ invoice, auditLogs });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await getInvoiceById(id);
  if (!existing) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }

  try {
    const raw = await req.json();
    const parsed = PatchSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid payload." },
        { status: 400 }
      );
    }

    const db = await ensureDb();
    const data = parsed.data;

    if (data.mode === "edit") {
      if (existing.status === "approved") {
        return NextResponse.json(
          { error: "Approved invoices cannot be edited." },
          { status: 400 }
        );
      }

      const invoiceDateISO =
        normalizeDateToISO(data.invoice_date) || data.invoice_date;
      const dueDateISO = data.due_date
        ? normalizeDateToISO(data.due_date) || data.due_date
        : null;
      const vatNumber = data.supplier_vat_number || null;
      const billToName =
        data.bill_to_name !== undefined
          ? data.bill_to_name || null
          : existing.bill_to_name;
      const discount =
        data.discount !== undefined ? data.discount : existing.discount;
      const poNumber = data.po_number || null;
      const currency = data.currency.toUpperCase();

      const validation = await validateInvoice({
        id: existing.id,
        file_hash: existing.file_hash,
        supplier_name: data.supplier_name,
        supplier_vat_number: vatNumber,
        bill_to_name: billToName,
        invoice_number: data.invoice_number,
        invoice_date: invoiceDateISO,
        due_date: dueDateISO,
        po_number: poNumber,
        currency,
        subtotal: data.subtotal,
        vat_amount: data.vat_amount,
        discount,
        total_amount: data.total_amount,
        line_items: existing.line_items,
        confidence: "high", // Clerk manually verified and saved fields
        extraction_notes: existing.extraction_notes,
      });

      await db.execute({
        sql: `
          UPDATE invoices
          SET supplier_name = ?,
              normalized_supplier = ?,
              supplier_vat_number = ?,
              bill_to_name = ?,
              normalized_vat = ?,
              invoice_number = ?,
              normalized_invoice_number = ?,
              invoice_date = ?,
              due_date = ?,
              po_number = ?,
              currency = ?,
              subtotal = ?,
              vat_amount = ?,
              discount = ?,
              total_amount = ?,
              confidence = 'high',
              status = ?,
              flags_json = ?
          WHERE id = ?
        `,
        args: [
          data.supplier_name,
          normalizeSupplierName(data.supplier_name),
          vatNumber,
          billToName,
          normalizeVatNumber(vatNumber),
          data.invoice_number,
          normalizeInvoiceNumber(data.invoice_number),
          invoiceDateISO,
          dueDateISO,
          poNumber,
          currency,
          data.subtotal,
          data.vat_amount,
          discount,
          data.total_amount,
          validation.status,
          JSON.stringify(validation.flags),
          id,
        ],
      });

      await insertAuditLog({
        invoice_id: id,
        action: "edited",
        actor: session.clerkName,
        note: `Fields updated and re-validated -> ${validation.status.replaceAll("_", " ")}.`,
      });
    } else {
      const note = (data.review_note ?? "").trim();

      if (
        data.decision === "approved" &&
        existing.flags.length > 0 &&
        note.length < 5
      ) {
        return NextResponse.json(
          {
            error:
              "Please enter a short review note (at least 5 characters) explaining why you are approving an invoice with warnings or duplicate flags.",
          },
          { status: 400 }
        );
      }

      if (data.decision === "rejected" && note.length < 3) {
        return NextResponse.json(
          { error: "Please enter a brief reason for rejecting this invoice." },
          { status: 400 }
        );
      }

      const now = new Date().toISOString();
      await db.execute({
        sql: `
          UPDATE invoices
          SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = ?
          WHERE id = ?
        `,
        args: [data.decision, session.clerkName, note || null, now, id],
      });

      await insertAuditLog({
        invoice_id: id,
        action: data.decision,
        actor: session.clerkName,
        note:
          note ||
          (data.decision === "approved"
            ? "One-click approval of clean invoice."
            : null),
      });
    }

    const [updated, auditLogs] = await Promise.all([
      getInvoiceById(id),
      getAuditLogs(id),
    ]);

    return NextResponse.json({ invoice: updated, auditLogs });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update invoice.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
