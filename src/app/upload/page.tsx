import { AppHeader } from "@/components/AppHeader";
import { UploadForm } from "@/components/UploadForm";
import { requireSessionOrRedirect } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function UploadPage() {
  const session = await requireSessionOrRedirect();

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader clerkName={session.clerkName} />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <UploadForm clerkName={session.clerkName} />
      </main>
    </div>
  );
}
