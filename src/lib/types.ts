import { z } from "zod";

export const InvoiceStatusSchema = z.enum([
  "safe_to_approve",
  "needs_review",
  "duplicate_blocked",
  "approved",
  "rejected",
]);

export type InvoiceStatus = z.infer<typeof InvoiceStatusSchema>;

export type FlagSeverity = "blocker" | "warning";

export interface ValidationFlag {
  code: string;
  severity: FlagSeverity;
  message: string;
  relatedInvoiceId?: string;
  relatedInvoiceNumber?: string;
  relatedSupplierName?: string;
  relatedStatus?: InvoiceStatus;
  relatedDate?: string;
}

export const LineItemSchema = z.object({
  description: z.string(),
  quantity: z.number(),
  unit_price: z.number(),
  amount: z.number(),
});

export type LineItem = z.infer<typeof LineItemSchema>;

export const GeminiExtractionSchema = z.object({
  supplier_name: z.string().default(""),
  supplier_vat_number: z.string().nullable().default(null),
  bill_to_name: z.string().nullable().default(null),
  invoice_number: z.string().default(""),
  invoice_date: z.string().default(""),
  due_date: z.string().nullable().default(null),
  po_number: z.string().nullable().default(null),
  currency: z.string().default("GBP"),
  subtotal: z.number().default(0),
  vat_amount: z.number().default(0),
  discount: z.number().default(0),
  total_amount: z.number().default(0),
  line_items: z.array(LineItemSchema).default([]),
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
  extraction_notes: z.string().nullable().default(null),
});

export type GeminiExtraction = z.infer<typeof GeminiExtractionSchema>;

export interface InvoiceRecord {
  id: string;
  file_name: string;
  file_hash: string;
  mime_type: string | null;
  has_file: boolean;
  supplier_name: string;
  supplier_vat_number: string | null;
  bill_to_name: string | null;
  invoice_number: string;
  invoice_date: string;
  due_date: string | null;
  po_number: string | null;
  currency: string;
  subtotal: number;
  vat_amount: number;
  discount: number;
  total_amount: number;
  line_items: LineItem[];
  confidence: "high" | "medium" | "low";
  extraction_notes: string | null;
  status: InvoiceStatus;
  flags: ValidationFlag[];
  source: "upload" | "csv_import" | "seed";
  reviewed_by: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  invoice_id: string;
  action: "uploaded" | "edited" | "approved" | "rejected" | "imported";
  actor: string;
  note: string | null;
  created_at: string;
}
