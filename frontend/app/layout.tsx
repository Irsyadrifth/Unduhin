import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-space",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Unduhin — All-in-One Media Downloader & Utility Tools",
  description:
    "Unduh video, audio, dan GIF dari media publik non-DRM. Potong klip, konversi file lokal, ekstrak subtitle dan thumbnail — semua dalam satu tempat, tanpa login.",
  keywords: [
    "media downloader",
    "video downloader",
    "mp3 converter",
    "gif maker",
    "trimmer video",
    "unduh video",
    "neobrutalism",
  ],
  authors: [{ name: "Unduhin" }],
  openGraph: {
    title: "Unduhin — Satu link. Semua format. Beres.",
    description:
      "All-in-one media downloader & utility tools untuk media publik non-DRM. Cepat, aman, dan tanpa login.",
    type: "website",
    locale: "id_ID",
    siteName: "Unduhin",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#F4F4F0",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={`${spaceGrotesk.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-cream font-sans text-ink antialiased">
        <a
          href="#konten"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:border-[3px] focus:border-ink focus:bg-lime focus:px-4 focus:py-3 focus:font-mono focus:text-sm focus:font-bold focus:shadow-brutal"
        >
          Lewati ke konten utama
        </a>
        {children}
      </body>
    </html>
  );
}
