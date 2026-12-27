import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Anek_Latin } from "next/font/google";
import "./globals.css";

// One type family for both scripts, so Hindi replies don't fall back to a mismatched font.
const latin = Anek_Latin({ variable: "--font-anek", subsets: ["latin", "latin-ext"] });
const devanagari = Anek_Devanagari({
  variable: "--font-anek-deva",
  subsets: ["devanagari"],
  preload: false,
});

export const metadata: Metadata = {
  title: { default: "Twiggy Genie", template: "%s · Twiggy Genie" },
  description: "Order food from Twiggy in plain language, here or from any MCP-capable assistant.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f6f2" },
    { media: "(prefers-color-scheme: dark)", color: "#111613" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${latin.variable} ${devanagari.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
