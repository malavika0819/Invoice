import { notFound } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { InvoiceReviewCard } from "@/components/InvoiceReviewCard";
import { requireSessionOrRedirect } from "@/lib/auth";
import { getAuditLogs, getInvoiceById } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function InvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSessionOrRedirect();
  const { id } = await params;

  const [invoice, auditLogs] = await Promise.all([
    getInvoiceById(id),
    getAuditLogs(id),
  ]);

  if (!invoice) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader clerkName={session.clerkName} />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <InvoiceReviewCard
          initialInvoice={invoice}
          initialAuditLogs={auditLogs}
          clerkName={session.clerkName}
        />
      </main>
    </div>
  );
}
