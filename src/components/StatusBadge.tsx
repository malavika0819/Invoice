import { getStatusLabel } from "@/lib/format";
import type { InvoiceStatus } from "@/lib/types";

const STYLES: Record<InvoiceStatus, string> = {
  safe_to_approve:
    "bg-emerald-50 text-emerald-700 border-emerald-200",
  needs_review:
    "bg-amber-50 text-amber-800 border-amber-200",
  duplicate_blocked:
    "bg-rose-50 text-rose-700 border-rose-200",
  approved:
    "bg-sky-50 text-sky-700 border-sky-200",
  rejected:
    "bg-slate-100 text-slate-600 border-slate-200",
};

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${STYLES[status]}`}
    >
      {getStatusLabel(status)}
    </span>
  );
}
