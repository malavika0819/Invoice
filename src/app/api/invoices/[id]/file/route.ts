import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getInvoiceFile } from "@/lib/db";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const file = await getInvoiceFile(id);

  if (!file) {
    return NextResponse.json(
      { error: "No stored document available for this invoice." },
      { status: 404 }
    );
  }

  const buffer = Buffer.from(file.file_data, "base64");
  const safeName = file.file_name.replace(/[^a-zA-Z0-9._-]/g, "_");

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": file.mime_type,
      "Content-Disposition": `inline; filename="${safeName}"`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
