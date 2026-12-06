import { NextResponse } from "next/server";
import {
  getSessionCookieOptions,
  signSessionToken,
  verifySharedPassword,
} from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      clerkName?: string;
      password?: string;
    };

    const clerkName = (body.clerkName ?? "").trim();
    const password = body.password ?? "";

    if (clerkName.length < 2) {
      return NextResponse.json(
        { error: "Please enter your full name for the audit log." },
        { status: 400 }
      );
    }

    if (!verifySharedPassword(password)) {
      return NextResponse.json(
        { error: "Incorrect shared team password." },
        { status: 401 }
      );
    }

    const token = signSessionToken(clerkName);
    const res = NextResponse.json({ ok: true, clerkName });
    res.cookies.set({
      ...getSessionCookieOptions(),
      value: token,
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}
