import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CivicLedger — Council Invoice Extraction & Review",
  description:
    "City council accounts payable invoice extraction, duplicate prevention, and clerk review workflow.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-GB">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
