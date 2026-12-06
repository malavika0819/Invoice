"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FileCheck2, FileUp, LogOut, TableProperties } from "lucide-react";

export function AppHeader({ clerkName }: { clerkName: string }) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const navItem = (href: string, label: string, icon: React.ReactNode) => {
    const active =
      href === "/" ? pathname === "/" : pathname.startsWith(href);
    return (
      <Link
        href={href}
        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
          active
            ? "bg-slate-900 text-white"
            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        }`}
      >
        {icon}
        {label}
      </Link>
    );
  };

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <FileCheck2 className="h-4 w-4" />
            </div>
            <div>
              <span className="block text-sm font-semibold leading-tight text-slate-900">
                CivicLedger AP
              </span>
              <span className="block text-[11px] leading-tight text-slate-500">
                City Council Invoice Review
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-1">
            {navItem(
              "/",
              "Review Queue",
              <FileCheck2 className="h-4 w-4" />
            )}
            {navItem(
              "/upload",
              "Upload Invoice",
              <FileUp className="h-4 w-4" />
            )}
            {navItem(
              "/import",
              "Import Paid CSV",
              <TableProperties className="h-4 w-4" />
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-600">
            Clerk: <strong className="font-semibold text-slate-900">{clerkName}</strong>
          </span>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
