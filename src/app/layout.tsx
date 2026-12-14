import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource/schibsted-grotesk/700.css";
import "@fontsource/schibsted-grotesk/800.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "How It Works",
  description: "Understand anything, one concept at a time.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
