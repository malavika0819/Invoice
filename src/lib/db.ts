import { createClient, type Client, type Row } from "@libsql/client";
import crypto from "node:crypto";
import {
  normalizeInvoiceNumber,
  normalizeSupplierName,
  normalizeVatNumber,
} from "./format";
import type {
  AuditLogRecord,
  InvoiceRecord,
  InvoiceStatus,
  LineItem,
  ValidationFlag,
} from "./types";

let clientInstance: Client | null = null;
let initPromise: Promise<void> | null = null;

export function getDbClient(): Client {
  if (!clientInstance) {
    const url = process.env.TURSO_DATABASE_URL || "file:local.db";
    const authToken = process.env.TURSO_AUTH_TOKEN || undefined;
    clientInstance = createClient({ url, authToken });
  }
  return clientInstance;
}

export async function ensureDb(): Promise<Client> {
  const db = getDbClient();
  if (!initPromise) {
    initPromise = initializeSchemaAndSeed(db).catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
  return db;
}

async function initializeSchemaAndSeed(db: Client): Promise<void> {
  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      file_name TEXT NOT NULL,
      file_hash TEXT NOT NULL,
      mime_type TEXT,
      file_data TEXT,
      supplier_name TEXT NOT NULL,
      normalized_supplier TEXT NOT NULL,
      supplier_vat_number TEXT,
      bill_to_name TEXT,
      normalized_vat TEXT,
      invoice_number TEXT NOT NULL,
      normalized_invoice_number TEXT NOT NULL,
      invoice_date TEXT NOT NULL,
      due_date TEXT,
      po_number TEXT,
      currency TEXT NOT NULL DEFAULT 'GBP',
      subtotal REAL NOT NULL DEFAULT 0,
      vat_amount REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      line_items_json TEXT NOT NULL DEFAULT '[]',
      confidence TEXT NOT NULL DEFAULT 'medium',
      extraction_notes TEXT,
      status TEXT NOT NULL,
      flags_json TEXT NOT NULL DEFAULT '[]',
      source TEXT NOT NULL DEFAULT 'upload',
      reviewed_by TEXT,
      review_note TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_invoices_file_hash
      ON invoices(file_hash);

    CREATE INDEX IF NOT EXISTS idx_invoices_supplier_inv
      ON invoices(normalized_supplier, normalized_invoice_number);

    CREATE INDEX IF NOT EXISTS idx_invoices_status
      ON invoices(status);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL,
      action TEXT NOT NULL,
      actor TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_audit_logs_invoice_id
      ON audit_logs(invoice_id);
  `);

  const columnsRes = await db.execute("PRAGMA table_info(invoices)");
  const columnNames = new Set(columnsRes.rows.map((row) => String(row.name)));
  if (!columnNames.has("bill_to_name")) {
    await db.execute("ALTER TABLE invoices ADD COLUMN bill_to_name TEXT");
  }
  if (!columnNames.has("discount")) {
    await db.execute(
      "ALTER TABLE invoices ADD COLUMN discount REAL NOT NULL DEFAULT 0"
    );
  }

  const countRes = await db.execute("SELECT COUNT(*) AS cnt FROM invoices");
  const count = Number(countRes.rows[0]?.cnt ?? 0);

  if (count === 0) {
    await seedHistoricalInvoices(db);
  }
}

async function seedHistoricalInvoices(db: Client): Promise<void> {
  const seeds = [
    {
      id: "seed-paid-001",
      file_name: "historical-ledger-seed.csv",
      supplier_name: "Thames Valley Civil Works Ltd",
      supplier_vat_number: "GB412987654",
      invoice_number: "INV-2026-0142",
      invoice_date: "2026-10-14",
      due_date: "2026-11-13",
      po_number: "PO-44810",
      subtotal: 1200.0,
      vat_amount: 240.0,
      total_amount: 1440.0,
      line_items: [
        {
          description: "Pothole resurfacing — High Street Ward",
          quantity: 1,
          unit_price: 1200.0,
          amount: 1200.0,
        },
      ],
      reviewed_by: "Historical Ledger Seed",
      review_note: "Paid via BACS Run #2026-42",
      created_at: "2026-10-15T09:30:00.000Z",
    },
    {
      id: "seed-paid-002",
      file_name: "historical-ledger-seed.csv",
      supplier_name: "Oakwood Grounds Maintenance",
      supplier_vat_number: "GB785123490",
      invoice_number: "OGM-8831",
      invoice_date: "2026-10-28",
      due_date: "2026-11-27",
      po_number: "PO-44902",
      subtotal: 650.0,
      vat_amount: 130.0,
      total_amount: 780.0,
      line_items: [
        {
          description: "Autumn park hedge trimming & green waste removal",
          quantity: 1,
          unit_price: 650.0,
          amount: 650.0,
        },
      ],
      reviewed_by: "Historical Ledger Seed",
      review_note: "Paid via BACS Run #2026-44",
      created_at: "2026-10-29T11:15:00.000Z",
    },
    {
      id: "seed-paid-003",
      file_name: "historical-ledger-seed.csv",
      supplier_name: "Apex Stationery & Print UK",
      supplier_vat_number: "GB223456789",
      invoice_number: "ASP-4409",
      invoice_date: "2026-11-05",
      due_date: "2026-12-05",
      po_number: "PO-45011",
      subtotal: 260.0,
      vat_amount: 52.0,
      total_amount: 312.0,
      line_items: [
        {
          description: "Council tax billing envelopes & A4 recycled paper",
          quantity: 1,
          unit_price: 260.0,
          amount: 260.0,
        },
      ],
      reviewed_by: "Historical Ledger Seed",
      review_note: "Paid via BACS Run #2026-45",
      created_at: "2026-11-06T14:05:00.000Z",
    },
  ];

  for (const s of seeds) {
    const syntheticHash = crypto
      .createHash("sha256")
      .update(`seed:${s.supplier_name}:${s.invoice_number}`)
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
        ) VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'GBP', ?, ?, ?, ?, 'high', NULL, 'approved', '[]', 'seed', ?, ?, ?, ?)
      `,
      args: [
        s.id,
        s.file_name,
        syntheticHash,
        s.supplier_name,
        normalizeSupplierName(s.supplier_name),
        s.supplier_vat_number,
        normalizeVatNumber(s.supplier_vat_number),
        s.invoice_number,
        normalizeInvoiceNumber(s.invoice_number),
        s.invoice_date,
        s.due_date,
        s.po_number,
        s.subtotal,
        s.vat_amount,
        s.total_amount,
        JSON.stringify(s.line_items),
        s.reviewed_by,
        s.review_note,
        s.created_at,
        s.created_at,
      ],
    });

    await db.execute({
      sql: `INSERT INTO audit_logs (id, invoice_id, action, actor, note, created_at) VALUES (?, ?, 'imported', ?, ?, ?)`,
      args: [
        crypto.randomUUID(),
        s.id,
        "System Seed",
        s.review_note,
        s.created_at,
      ],
    });
  }
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function rowToInvoiceRecord(row: Row): InvoiceRecord {
  return {
    id: String(row.id),
    file_name: String(row.file_name),
    file_hash: String(row.file_hash),
    mime_type: row.mime_type ? String(row.mime_type) : null,
    has_file: Boolean(row.has_file ?? (row.file_data ? 1 : 0)),
    supplier_name: String(row.supplier_name),
    supplier_vat_number: row.supplier_vat_number
      ? String(row.supplier_vat_number)
      : null,
    bill_to_name: row.bill_to_name ? String(row.bill_to_name) : null,
    invoice_number: String(row.invoice_number),
    invoice_date: String(row.invoice_date),
    due_date: row.due_date ? String(row.due_date) : null,
    po_number: row.po_number ? String(row.po_number) : null,
    currency: String(row.currency || "GBP"),
    subtotal: Number(row.subtotal ?? 0),
    vat_amount: Number(row.vat_amount ?? 0),
    discount: Number(row.discount ?? 0),
    total_amount: Number(row.total_amount ?? 0),
    line_items: parseJsonSafe<LineItem[]>(row.line_items_json, []),
    confidence:
      row.confidence === "high" ||
      row.confidence === "medium" ||
      row.confidence === "low"
        ? row.confidence
        : "medium",
    extraction_notes: row.extraction_notes
      ? String(row.extraction_notes)
      : null,
    status: String(row.status) as InvoiceStatus,
    flags: parseJsonSafe<ValidationFlag[]>(row.flags_json, []),
    source:
      row.source === "upload" ||
      row.source === "csv_import" ||
      row.source === "seed"
        ? row.source
        : "upload",
    reviewed_by: row.reviewed_by ? String(row.reviewed_by) : null,
    review_note: row.review_note ? String(row.review_note) : null,
    reviewed_at: row.reviewed_at ? String(row.reviewed_at) : null,
    created_at: String(row.created_at),
  };
}

const INVOICE_SELECT_COLUMNS = `
  id, file_name, file_hash, mime_type,
  CASE WHEN file_data IS NOT NULL AND length(file_data) > 0 THEN 1 ELSE 0 END AS has_file,
  supplier_name, supplier_vat_number, bill_to_name, invoice_number, invoice_date, due_date, po_number,
  currency, subtotal, vat_amount, discount, total_amount, line_items_json,
  confidence, extraction_notes, status, flags_json, source,
  reviewed_by, review_note, reviewed_at, created_at
`;

export async function listInvoices(opts?: {
  status?: string;
  query?: string;
}): Promise<InvoiceRecord[]> {
  const db = await ensureDb();
  const conditions: string[] = [];
  const args: (string | number)[] = [];

  if (opts?.status && opts.status !== "all") {
    conditions.push("status = ?");
    args.push(opts.status);
  }

  if (opts?.query && opts.query.trim()) {
    const q = `%${opts.query.trim().toLowerCase()}%`;
    conditions.push(
      "(LOWER(supplier_name) LIKE ? OR LOWER(invoice_number) LIKE ? OR LOWER(COALESCE(po_number, '')) LIKE ?)"
    );
    args.push(q, q, q);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const res = await db.execute({
    sql: `SELECT ${INVOICE_SELECT_COLUMNS} FROM invoices ${where} ORDER BY created_at DESC`,
    args,
  });

  return res.rows.map(rowToInvoiceRecord);
}

export async function getInvoiceCounts(): Promise<Record<string, number>> {
  const db = await ensureDb();
  const res = await db.execute(
    "SELECT status, COUNT(*) AS cnt FROM invoices GROUP BY status"
  );
  const counts: Record<string, number> = {
    all: 0,
    safe_to_approve: 0,
    needs_review: 0,
    duplicate_blocked: 0,
    approved: 0,
    rejected: 0,
  };
  for (const row of res.rows) {
    const status = String(row.status);
    const cnt = Number(row.cnt ?? 0);
    counts[status] = cnt;
    counts.all += cnt;
  }
  return counts;
}

export async function getInvoiceById(id: string): Promise<InvoiceRecord | null> {
  const db = await ensureDb();
  const res = await db.execute({
    sql: `SELECT ${INVOICE_SELECT_COLUMNS} FROM invoices WHERE id = ? LIMIT 1`,
    args: [id],
  });
  if (res.rows.length === 0) return null;
  return rowToInvoiceRecord(res.rows[0]);
}

export async function getInvoiceFile(
  id: string
): Promise<{ mime_type: string; file_name: string; file_data: string } | null> {
  const db = await ensureDb();
  const res = await db.execute({
    sql: "SELECT file_name, mime_type, file_data FROM invoices WHERE id = ? LIMIT 1",
    args: [id],
  });
  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  if (!row.file_data || !row.mime_type) return null;
  return {
    file_name: String(row.file_name),
    mime_type: String(row.mime_type),
    file_data: String(row.file_data),
  };
}

export async function getAuditLogs(invoiceId: string): Promise<AuditLogRecord[]> {
  const db = await ensureDb();
  const res = await db.execute({
    sql: "SELECT id, invoice_id, action, actor, note, created_at FROM audit_logs WHERE invoice_id = ? ORDER BY created_at DESC",
    args: [invoiceId],
  });
  return res.rows.map((r) => ({
    id: String(r.id),
    invoice_id: String(r.invoice_id),
    action: String(r.action) as AuditLogRecord["action"],
    actor: String(r.actor),
    note: r.note ? String(r.note) : null,
    created_at: String(r.created_at),
  }));
}

export async function insertAuditLog(entry: {
  invoice_id: string;
  action: AuditLogRecord["action"];
  actor: string;
  note?: string | null;
}): Promise<void> {
  const db = await ensureDb();
  await db.execute({
    sql: "INSERT INTO audit_logs (id, invoice_id, action, actor, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    args: [
      crypto.randomUUID(),
      entry.invoice_id,
      entry.action,
      entry.actor,
      entry.note ?? null,
      new Date().toISOString(),
    ],
  });
}

export interface DuplicateCandidateRow {
  id: string;
  file_hash: string;
  supplier_name: string;
  normalized_supplier: string;
  normalized_vat: string;
  invoice_number: string;
  normalized_invoice_number: string;
  invoice_date: string;
  currency: string;
  total_amount: number;
  status: InvoiceStatus;
}

export async function getNonRejectedInvoices(
  excludeId?: string
): Promise<DuplicateCandidateRow[]> {
  const db = await ensureDb();
  const res = await db.execute({
    sql: `
      SELECT id, file_hash, supplier_name, normalized_supplier, COALESCE(normalized_vat, '') AS normalized_vat,
             invoice_number, normalized_invoice_number, invoice_date, currency, total_amount, status
      FROM invoices
      WHERE status != 'rejected' ${excludeId ? "AND id != ?" : ""}
    `,
    args: excludeId ? [excludeId] : [],
  });

  return res.rows.map((r) => ({
    id: String(r.id),
    file_hash: String(r.file_hash),
    supplier_name: String(r.supplier_name),
    normalized_supplier: String(r.normalized_supplier),
    normalized_vat: String(r.normalized_vat || ""),
    invoice_number: String(r.invoice_number),
    normalized_invoice_number: String(r.normalized_invoice_number),
    invoice_date: String(r.invoice_date),
    currency: String(r.currency || "GBP"),
    total_amount: Number(r.total_amount ?? 0),
    status: String(r.status) as InvoiceStatus,
  }));
}
