import { AppHeader } from "@/components/AppHeader";
import { InvoiceQueueClient } from "@/components/InvoiceQueueClient";
import { requireSessionOrRedirect } from "@/lib/auth";
import { getInvoiceCounts, listInvoices } from "@/lib/db";
import { getReviewThresholdGBP } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await requireSessionOrRedirect();
  const [invoices, counts] = await Promise.all([
    listInvoices(),
    getInvoiceCounts(),
  ]);

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader clerkName={session.clerkName} />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <InvoiceQueueClient
          initialInvoices={invoices}
          counts={counts}
          reviewThresholdGBP={getReviewThresholdGBP()}
        />
      </main>
    </div>
  );
}
