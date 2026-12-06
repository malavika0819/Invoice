import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { normalizeDateToISO } from "./format";
import { GeminiExtractionSchema, type GeminiExtraction } from "./types";

const INVOICE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    supplier_name: {
      type: Type.STRING,
      description: "Legal or trading name of the supplier issuing the invoice.",
    },
    supplier_vat_number: {
      type: Type.STRING,
      nullable: true,
      description:
        "UK VAT registration number (e.g. GB123456789) if shown, otherwise null.",
    },
    bill_to_name: {
      type: Type.STRING,
      nullable: true,
      description:
        "Recipient ('Bill To' / 'Invoice To') organization or person name printed on the invoice, if shown; otherwise null.",
    },
    invoice_number: {
      type: Type.STRING,
      description: "Invoice reference or number.",
    },
    invoice_date: {
      type: Type.STRING,
      description:
        "Invoice issue date formatted as YYYY-MM-DD. UK invoices typically print DD/MM/YYYY — convert accurately to YYYY-MM-DD.",
    },
    due_date: {
      type: Type.STRING,
      nullable: true,
      description:
        "Payment due date formatted as YYYY-MM-DD if shown, otherwise null.",
    },
    po_number: {
      type: Type.STRING,
      nullable: true,
      description:
        "Council Purchase Order (PO) number or Order Reference if printed on the invoice, otherwise null.",
    },
    currency: {
      type: Type.STRING,
      description: "3-letter ISO currency code, e.g. GBP for £, EUR for €, USD for $.",
    },
    subtotal: {
      type: Type.NUMBER,
      description: "Net amount before VAT. If not printed separately, derive or use total_amount - vat_amount.",
    },
    vat_amount: {
      type: Type.NUMBER,
      description: "Total VAT / tax charged. Use 0 if no VAT is charged.",
    },
    discount: {
      type: Type.NUMBER,
      description:
        "Total discount or deduction applied to the invoice. Use 0 if no discount is shown.",
    },
    total_amount: {
      type: Type.NUMBER,
      description: "Gross total payable including VAT.",
    },
    line_items: {
      type: Type.ARRAY,
      description: "Individual line items listed on the invoice.",
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING },
          quantity: { type: Type.NUMBER },
          unit_price: { type: Type.NUMBER },
          amount: {
            type: Type.NUMBER,
            description: "Line total (net of VAT if subtotal excludes VAT).",
          },
        },
        required: ["description", "quantity", "unit_price", "amount"],
      },
    },
    confidence: {
      type: Type.STRING,
      format: "enum",
      enum: ["high", "medium", "low"],
      description:
        "high if all key fields and numbers are crisp and legible; medium if minor ambiguity; low if blurry, cropped, handwritten, or illegible.",
    },
    extraction_notes: {
      type: Type.STRING,
      nullable: true,
      description:
        "Short note explaining any illegible text, ambiguous numbers, or missing fields; null if clean.",
    },
  },
  required: [
    "supplier_name",
    "invoice_number",
    "invoice_date",
    "currency",
    "subtotal",
    "vat_amount",
    "total_amount",
    "line_items",
    "confidence",
  ],
};

const EXTRACTION_PROMPT = `You are an accounts payable assistant for a UK city council.
Extract structured data from this supplier invoice (PDF or scanned image).

Rules:
- Invoices are normally in British Pounds (GBP, £) and UK date format (DD/MM/YYYY). Convert all dates to ISO YYYY-MM-DD (for example, 04/11/2026 -> 2026-11-04).
- Look carefully for a Purchase Order / PO / Order Ref number. If none is present, return null for po_number.
- Look for the 'Bill To' / 'Invoice To' recipient organization or name and return it as bill_to_name (or null if not printed).
- Extract any invoice discount or deduction into discount (or 0 if none is shown).
- Look for a UK VAT registration number (e.g. GB 123 4567 89). If absent, return null.
- Extract numbers faithfully as printed; do not invent or silently fix arithmetic errors on the document.
- If any key value is blurred, cut off, or hard to read, lower confidence to "medium" or "low" and explain briefly in extraction_notes.`;

export async function extractInvoiceWithGemini(
  buffer: Buffer,
  mimeType: string
): Promise<GeminiExtraction> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add it to .env.local (or Vercel environment variables)."
    );
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const ai = new GoogleGenAI({ apiKey });

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        inlineData: {
          mimeType,
          data: buffer.toString("base64"),
        },
      },
      { text: EXTRACTION_PROMPT },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: INVOICE_RESPONSE_SCHEMA,
      temperature: 0.1,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty response for this document.");
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(text);
  } catch {
    throw new Error("Gemini returned invalid JSON during extraction.");
  }

  const parsed = GeminiExtractionSchema.parse(rawJson);

  return {
    ...parsed,
    supplier_name: parsed.supplier_name.trim(),
    supplier_vat_number: parsed.supplier_vat_number?.trim() || null,
    bill_to_name: parsed.bill_to_name?.trim() || null,
    invoice_number: parsed.invoice_number.trim(),
    invoice_date: normalizeDateToISO(parsed.invoice_date) || parsed.invoice_date.trim(),
    due_date: parsed.due_date
      ? normalizeDateToISO(parsed.due_date) || parsed.due_date.trim()
      : null,
    po_number: parsed.po_number?.trim() || null,
    currency: (parsed.currency || "GBP").trim().toUpperCase(),
  };
}
