"use client";

import { ArrowUp, Copyright, ExternalLink, Heart, ShieldCheck } from "lucide-react";
import { Logo, focusUrlInput, scrollToId } from "./ui";

const TOOL_LINKS = [
  { href: "#downloader", label: "Downloader" },
  { href: "#converter", label: "Konverter lokal" },
  { href: "#trimmer", label: "Trimmer video" },
  { href: "#history", label: "Riwayat" },
];

const FORMAT_LINKS = ["MP4 · 360p–1080p", "MP3 · 128–320 kbps", "WAV & M4A", "GIF · 10–20 fps", "Subtitle .VTT", "Thumbnail HD"];

const INFO_LINKS = [
  { href: "#cara-kerja", label: "Cara kerja" },
  { href: "#faq", label: "FAQ" },
  { href: "#faq", label: "Batas & durasi" },
  { href: "#faq", label: "Keamanan file" },
];

const TECH_STACK = ["Next.js", "FastAPI", "yt-dlp", "FFmpeg", "Tailwind CSS"];

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="relative overflow-hidden bg-ink text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-grid-violet opacity-40"
      />

      {/* top marquee strip */}
      <div className="relative flex items-center justify-between gap-4 overflow-hidden border-b-2 border-white/15 bg-ink px-5 py-3 sm:px-8">
        <p className="truncate font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white/45">
          UNDUHIN © {year} — All-in-One Media Downloader &amp; Utility Tools
        </p>
        <button
          type="button"
          onClick={() => scrollToId("top")}
          className="btn-pop inline-flex shrink-0 items-center gap-1.5 rounded-lg border-2 border-white/30 bg-transparent px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white transition-colors hover:border-lime hover:text-lime"
        >
          <ArrowUp className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
          Ke atas
        </button>
      </div>

      <div className="shell relative py-12 sm:py-14 lg:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.35fr_0.75fr_0.95fr_0.8fr] lg:gap-8">
          {/* brand */}
          <div>
            <Logo light />
            <p className="mt-5 max-w-sm text-sm font-medium leading-relaxed text-white/65">
              Satu tempat untuk mengunduh video, audio, dan GIF dari media publik non-DRM — plus
              konverter lokal, trimmer klip, subtitle, dan thumbnail. Cepat, aman, tanpa login.
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              {["Tanpa login", "Tanpa watermark", "Gratis"].map((tag, index) => (
                <span
                  key={tag}
                  className={
                    index === 0
                      ? "rounded-md border-2 border-lime bg-lime px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-ink"
                      : "rounded-md border-2 border-white/25 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-white/80"
                  }
                >
                  {tag}
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={focusUrlInput}
              className="btn-pop btn-pop-black mt-6 inline-flex items-center gap-2 rounded-xl border-[3px] border-white bg-lime px-4 py-3 font-display text-sm font-bold uppercase tracking-wide text-ink shadow-brutal-lime"
            >
              Mulai unduh sekarang
            </button>
          </div>

          {/* tools */}
          <nav aria-label="Tautan alat">
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-lime">
              Alat
            </h3>
            <ul className="mt-4 space-y-2.5">
              {TOOL_LINKS.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    className="text-sm font-medium text-white/70 transition-colors hover:text-lime"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* formats */}
          <div>
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-lime">
              Format didukung
            </h3>
            <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
              {FORMAT_LINKS.map((label) => (
                <li key={label} className="flex items-center gap-2 text-sm font-medium text-white/70">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange" aria-hidden="true" />
                  {label}
                </li>
              ))}
            </ul>
          </div>

          {/* info + tech */}
          <div>
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-lime">
              Info
            </h3>
            <ul className="mt-4 space-y-2.5">
              {INFO_LINKS.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-white/70 transition-colors hover:text-lime"
                  >
                    {link.label}
                    <ExternalLink className="h-3 w-3 opacity-50" strokeWidth={2.6} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>

            <h3 className="mt-7 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-lime">
              Dibangun dengan
            </h3>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {TECH_STACK.map((tech) => (
                <span
                  key={tech}
                  className="rounded-md border-2 border-white/20 bg-white/5 px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-white/70"
                >
                  {tech}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* disclaimer */}
        <div className="mt-10 rounded-xl border-2 border-white/20 bg-white/[0.04] p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-lime bg-lime/10 text-lime">
              <ShieldCheck className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
            </span>
            <p className="text-xs font-medium leading-relaxed text-white/60 sm:text-[13px]">
              <b className="text-white/85">Pemberitahuan penggunaan:</b> Unduhin hanya untuk media
              publik non-DRM dan konten yang kamu miliki, berlisensi terbuka, atau diizinkan untuk
              diunduh. Kamu bertanggung jawab mematuhi ketentuan layanan platform dan hukum hak
              cipta yang berlaku. File sementara di server dihapus otomatis setelah 30 menit;
              riwayat tersimpan hanya di browser milikmu.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-3 border-t-2 border-white/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-white/45">
            <Copyright className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
            {year} Unduhin. Proyek demo utilitas media.
          </p>
          <p className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-white/45">
            Dibuat dengan
            <Heart className="h-3.5 w-3.5 text-orange" fill="currentColor" strokeWidth={0} aria-hidden="true" />
            untuk kreator Indonesia.
          </p>
        </div>
      </div>
    </footer>
  );
}
