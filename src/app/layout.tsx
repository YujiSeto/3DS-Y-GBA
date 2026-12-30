import type { Metadata } from "next";
import { Chakra_Petch, Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";

const chakraPetch = Chakra_Petch({
  subsets: ["latin"],
  weight: "700",
  style: "italic",
  variable: "--font-gba",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "3DS Y GBA — Client-Side 3DS NATIVE_FIRM GBA Forwarder Studio",
  description:
    "100% client-side studio for creating Nintendo 3DS .cia GBA forwarders (gpSP / mGBA NATIVE_FIRM) with authentic PICA200 RGB565 Morton SMDH icons, banners, RSF specs, and bannertool/makerom orchestration.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${chakraPetch.variable} ${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable} dark`}
    >
      <body className="min-h-screen bg-[#0B0D13] text-slate-100 font-sans antialiased selection:bg-indigo-500/35 selection:text-indigo-100">
        {children}
      </body>
    </html>
  );
}
