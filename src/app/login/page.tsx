import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { getSession, isUsingDefaultPassword } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await getSession();
  if (session) {
    redirect("/");
  }

  return <LoginForm usingDefaultPass={isUsingDefaultPassword()} />;
}
