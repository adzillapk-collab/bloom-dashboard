import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const openSauce = localFont({
  src: [
    { path: "../fonts/open-sauce-sans-400.woff2", weight: "400", style: "normal" },
    { path: "../fonts/open-sauce-sans-500.woff2", weight: "500", style: "normal" },
    { path: "../fonts/open-sauce-sans-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-open-sauce",
});

export const metadata: Metadata = {
  title: { default: "Bloom", template: "%s · Bloom" },
  description: "Briefs, edits, review and launch tracking for video ads.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={openSauce.variable}>
      <body>{children}</body>
    </html>
  );
}
