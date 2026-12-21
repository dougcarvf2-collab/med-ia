import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], display: "swap", variable: "--font-mono", weight: ["500"] });

export const metadata: Metadata = {
  title: { default: "MED.IA", template: "%s · MED.IA" },
  description: "Atendimento, CRM e agenda para clínicas.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className={`${inter.className} ${mono.variable}`}>{children}</body>
    </html>
  );
}
