import type { Metadata, Viewport } from "next";
import { Press_Start_2P, VT323 } from "next/font/google";
import "./globals.css";

const pixel = Press_Start_2P({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-pixel",
});

const term = VT323({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-term",
});

export const metadata: Metadata = {
  title: "ASTRO IDLE — Patrulha Espacial 16-bit",
  description:
    "Jogo idle de nave estilo Super Nintendo: upgrades, chefes e pesquisas que continuam rodando até com o jogo minimizado.",
};

export const viewport: Viewport = {
  themeColor: "#05060e",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body className={`${pixel.variable} ${term.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}
