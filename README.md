# CivicLedger AP — City Council Invoice Extraction & Duplicate Check

Small, practical accounts payable tool for UK city council finance clerks. Upload supplier invoices (PDF or scanned image), extract structured data via the Gemini API, check UK VAT / PO / spend thresholds / duplicate payments, preview the original document, and record one-click clerk approvals in an audit trail.

## Stack

- **Framework:** Next.js (App Router, TypeScript, Tailwind CSS)
- **AI Extraction:** Gemini API (`@google/genai`, `gemini-3.5-flash-lite` structured JSON output)
- **Database:** Turso / libSQL (`@libsql/client`) — uses local `file:local.db` in development and Turso in production on Vercel
- **Auth:** Shared team password + clerk name stored in an HMAC-signed HTTP-only cookie

## Local Setup

1. Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. Set `GEMINI_API_KEY` in `.env.local`.
   - `TURSO_DATABASE_URL` defaults to `file:local.db` if omitted.
   - `APP_PASSWORD` defaults to `council-demo-pass` in local dev if omitted.
   - `REVIEW_THRESHOLD_GBP` defaults to `5000`.
3. Run the dev server:
   ```bash
   npm run dev
   ```
4. Visit `http://localhost:3000`, sign in with your clerk name + password, and explore:
   - **Pre-seeded paid invoices** (3 UK council records) ready to demonstrate the "paid twice" duplicate blocker.
   - **Import Paid CSV** (`/import`) with a one-click sample CSV loader.
   - **Upload Invoice** (`/upload`) to extract a PDF or image invoice and review/approve it.

## Deploying to Vercel Free Tier

1. Create a free database on [Turso](https://turso.tech/) and copy the database URL and auth token.
2. Deploy to Vercel and configure environment variables:
   - `GEMINI_API_KEY`
   - `TURSO_DATABASE_URL` (`libsql://...`)
   - `TURSO_AUTH_TOKEN`
   - `REVIEW_THRESHOLD_GBP` (e.g. `5000`)
   - `APP_PASSWORD` (shared team password)
   - `AUTH_SECRET` (random secret string)

## Validation Rules

- **Duplicate Blockers (`duplicate_blocked`):**
  - Exact same file SHA-256 hash uploaded twice.
  - Same normalized supplier name (or UK VAT number) + normalized invoice number against any non-rejected invoice (including seeded/CSV historical paid invoices).
- **Human Review Warnings (`needs_review`):**
  - Suspected fuzzy duplicate (same supplier + exact total + date within ±7 days).
  - Missing Purchase Order (PO) number (warning, not blocker).
  - Total exceeds `REVIEW_THRESHOLD_GBP` (default £5,000).
  - UK VAT arithmetic mismatch (`subtotal + vat != total`) or non-standard VAT rate (not 20% or 5%).
  - Line items sum mismatch, non-GBP currency, date anomaly, missing core fields, or low/medium extraction confidence.
- **No Auto-Approve:** Clean invoices are marked `safe_to_approve` and still require a clerk's one-click approval.

## Known MVP Limits

- **Authentication:** Uses a shared team password plus self-entered clerk name for audit attribution rather than individual user accounts/SSO.
- **Upload Size:** Capped at 4 MB per invoice to fit Vercel free tier serverless request body limits and inline libSQL storage.
