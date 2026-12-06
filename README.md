# Invoice Review for a City Council (CivicLedger AP): Malavika Rayanapeta

**Live demo:** https://invoice-liart-nine.vercel.app (login password is in the submission form)
**Demo video:** `<paste link>`
**Other documents:** [Questions & Assumptions](./QUESTIONS_AND_ASSUMPTIONS.md) · [Verification Log](./VERIFICATION_LOG.md) · [Prompts](./PROMPTS.md)

> Lines marked **[CONFIRM]** need a quick check against your code before you submit. Delete the marker once checked.

## The problem, in my words

A council accounts team retypes hundreds of supplier invoices a week. Retyping causes mistakes, and last month one invoice was paid twice. The goal is not "read invoices with AI". The goal is that **a clerk can tell, quickly and correctly, what is safe to approve and what needs a human look**, and that the same invoice cannot be paid twice unnoticed.

That led to two design rules:

1. **The AI only reads. Plain code decides.** Gemini extracts fields. A TypeScript module (`validate.ts`) runs the checks and sets the status. The model never sets the verdict, so the verdict is repeatable, testable, and cannot be talked into approving something.
2. **Show your work.** A wrong value that looks right is worse than a blank. The clerk sees the original document next to the extracted fields, and every warning says why.

## Questions I asked (and the answers), and questions I'd still ask

I had no council contact, so none of my questions were answered by the customer. The full list, grouped by theme with what I assumed for each, is in [QUESTIONS_AND_ASSUMPTIONS.md](./QUESTIONS_AND_ASSUMPTIONS.md). The three that matter most:

- Can invoice data be sent to a third-party AI service at all, and where must it be stored?
- What exactly counts as a duplicate to the council, and can I get a list of past payments to load?
- Which payment system sits behind this, and is a CSV export enough?

## Assumptions I made

- Currency GBP, UK VAT, dates DD/MM/YYYY. Other currencies are flagged for review, not converted.
- A configurable review threshold (default £5,000, GBP only) always needs a human.
- Every invoice needs a clerk's explicit approval. Nothing is auto-approved, even "safe" ones.
- A missing purchase order is a warning, not a blocker.
- An invoice should be addressed to the council (`COUNCIL_NAME`). Otherwise it is flagged.
- A shared password plus a clerk name written to the audit log is enough for a prototype.
- Files up to about 4 MB (the free hosting request limit).
- Past paid invoices can be loaded from a CSV so duplicates are caught from day one. The live demo starts with three **synthetic** seeded ledger records so duplicate detection can be shown. They are not real data.

## What I built and how to run it

**Stack:** Next.js (App Router, TypeScript), Gemini API for extraction, Turso (libSQL) for storage, Vercel for hosting, Vitest for tests.

**Flow:** a clerk uploads a PDF or image. Gemini returns structured JSON. `validate.ts` runs deterministic checks and duplicate detection against the database. The clerk sees a verdict, reviews or edits fields, then approves or rejects. Every action goes to an audit log.

**Screens**
- **Review Queue:** counts by status (Safe, Needs Review, Duplicate Blocked, Approved), filter tabs, and a search box.
- **Invoice page:** the original document beside editable fields, a banner with the verdict and reasons, extracted line items, a decision box, and the audit trail.
- **Import Paid CSV:** loads past payments into the duplicate check.

**Checks (all plain code, not AI)**
- Duplicates: same file (hash), same vendor and invoice number after normalising, and near-matches. A duplicate blocks the invoice, and the first record is linked.
- Required fields present, dates valid, due date not before invoice date, invoice not stale.
- Arithmetic: line items add up to the subtotal, and subtotal plus tax equals the total. **[CONFIRM discount is included in the total check]**
- Tax: the UK VAT rate check runs only for GBP invoices.
- Currency differs from GBP; total above the review threshold (GBP only). **[CONFIRM threshold skips non-GBP]**
- Missing purchase order.
- Invoice addressed to someone other than the council.
- Overriding a warning or duplicate needs a written reason, and is recorded in the audit trail.

**Run it locally**

```bash
git clone https://github.com/malavika0819/Invoice.git
cd Invoice
npm install
cp .env.example .env.local     # then fill in the values
npm run dev                    # http://localhost:3000
npm test                       # unit tests
```

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Gemini key from aistudio.google.com/apikey |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Turso database. Locally a `file:` URL also works. |
| `REVIEW_THRESHOLD_GBP` | Spend that always needs human review (default 5000) |
| `COUNCIL_NAME` | Name the invoice must be addressed to. **If blank, the check is off.** |
| `APP_PASSWORD` | Shared login password |

**Deployment:** GitHub to Vercel (free Hobby plan), with Turso for the database. A local SQLite file would not survive Vercel's serverless environment.

## How I checked it works

The full record is in [VERIFICATION_LOG.md](./VERIFICATION_LOG.md). In short:

- **Test invoices:** clean images (Summit Business Solutions, Summit Supply Co., Maple Ridge Solutions), and a 65-page synthetic PDF with planted duplicates, arithmetic errors and already-paid invoices.
- **How I checked:** I compared each extracted field against the document by eye and recalculated subtotals, tax and totals by hand. For example, Maple Ridge: 3×1,099 + 3×329 + 3×99 + 249 = 4,830.00, and 8.25% tax is 398.48, giving 5,228.48. All matched the tool.
- **Duplicate test:** uploading the same Maple Ridge file twice. The second was blocked as an exact duplicate and linked to the first.
- **Unit tests:** cover the bill-to check, the VAT check for GBP and non-GBP, and the stale-invoice message.

**What the tool got wrong, and how I fixed it**
1. The first version took only page 1 of a multi-invoice PDF and ignored the rest, with no warning. **[CONFIRM fixed, or move this to Known limits]**
2. Field labels said "UK VAT (£)" on USD invoices. They now follow the extracted currency.
3. A UK VAT-rate warning fired on US sales tax. It now applies to GBP only.
4. The "invoice addressed to someone else" check did nothing at first. The cause was a blank `COUNCIL_NAME`, not the code. It worked after I set the variable and re-validated.
5. The stale-invoice warning said "over 12 months old" for a 22-month-old invoice. It now shows the age in months.
6. Overriding a duplicate warning is possible with a note. I judged this too weak for an exact duplicate of an approved invoice (see "What I'd do next").

**Not yet tested (said honestly):** an invoice re-saved so its bytes differ, scanned or skewed photos, an invoice with embedded "ignore previous instructions" text, and the 65-page file's duplicate pages 61 to 65. **[Update this list as you run them]**

## How I used AI tools

- **Antigravity (coding agent):** scaffolded the app and wrote the first version of most files. I used planning mode, read its plan and diffs before applying them, and asked for changes. For example, I pushed back on storing money as floating-point numbers and on keeping the document preview optional. **[CONFIRM and add your own examples]**
- **Claude:** helped me plan the design, review the agent's plan and diffs, interpret screenshots of failures, and draft documents and prompts. The checks and test results are my own observations.
- **Gemini API:** the runtime extraction model. It is told to return null rather than guess, and to treat text in the document as data, not instructions.
- **Responsibility:** I ran the tests and invoices myself, wrote the log from what I saw, and read the code I am submitting. **[CONFIRM: only keep this if true]** Prompts I used are in `PROMPTS.md`.

## Known limits

- **Data privacy:** the free Gemini tier may use submitted data to improve Google products. That is not acceptable for real council data. A real deployment needs a paid or enterprise tier, or an approved provider, plus the council's answer on data residency.
- **Upload size:** the free host limits requests to about 4.5 MB, so large scans can be rejected.
- **Multi-invoice PDFs:** each upload is treated as one invoice. **[CONFIRM]**
- **Login:** a shared password. The clerk's name is typed in and not verified, so the audit trail shows who someone said they were.
- **Duplicate overrides:** a blocked duplicate can be approved with a written note. There is no hard block yet for duplicates of already-approved invoices.
- **Duplicate scope:** the tool only knows invoices in its own database or the imported ledger.
- **Confidence:** one overall confidence label per invoice, not per field.
- **Poor scans and handwriting:** the tool may flag them but cannot fix them.
- **Sample size:** tested on a small set of mostly clean, synthetic invoices. Accuracy on real council invoices is unknown.

## What I'd do next with more time

- Make a duplicate of an already-approved invoice a hard block, with only "reject" allowed.
- Split multi-invoice PDFs into one record per page.
- Per-field confidence and a "value not found in the document text" check to catch invented values.
- Real user accounts, roles, and approval limits by amount.
- An export to the council's payment system, and supplier master data (including alerts when a supplier's bank details change, a common fraud pattern).
- A larger test set of real, anonymised invoices with field-level accuracy tracking.

Order: one clean invoice approved, one flagged invoice with the reasons explained, one duplicate caught against the seeded ledger, then the audit trail.
