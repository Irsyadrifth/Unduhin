"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { getHealth } from "@/lib/api";
import { cn } from "@/lib/format";
import type { HealthResponse } from "@/lib/types";
import { Logo, focusUrlInput } from "./ui";

const NAV_LINKS = [
  { href: "#downloader", label: "Downloader" },
  { href: "#converter", label: "Converter" },
  { href: "#trimmer", label: "Trimmer" },
  { href: "#history", label: "History" },
];

type ServerState = "checking" | "online" | "degraded" | "offline";

function useServerStatus(): { state: ServerState; health: HealthResponse | null } {
  const [status, setStatus] = useState<{ state: ServerState; health: HealthResponse | null }>({
    state: "checking",
    health: null,
  });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    const check = async () => {
      try {
        const data = await getHealth();
        if (cancelled) return;
        setStatus({ state: data.status === "ok" ? "online" : "degraded", health: data });
      } catch {
        if (cancelled) return;
        setStatus({ state: "offline", health: null });
      }
    };

    void check();
    timer = setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return status;
}

function statusDetails(state: ServerState, health: HealthResponse | null): {
  dot: string;
  short: string;
  long: string;
  title: string;
  chip: string;
} {
  if (state === "online") {
    return {
      dot: "bg-lime",
      short: "Online",
      long: "Server online",
      title: health
        ? `Semua mesin siap · FFmpeg ✓ · yt-dlp ${health.tools.yt_dlp ?? ""} · ${health.active_jobs}/${health.max_concurrent_jobs} tugas aktif`
        : "Server siap",
      chip: "bg-white text-ink",
    };
  }
  if (state === "degraded") {
    const missing = health
      ? [
          !health.tools.ffmpeg ? "FFmpeg" : null,
          !health.tools.ffprobe ? "FFprobe" : null,
          !health.tools.yt_dlp ? "yt-dlp" : null,
        ].filter(Boolean)
      : [];
    return {
      dot: "bg-orange",
      short: "Terbatas",
      long: "Mode terbatas",
      title: `Sebagian fitur belum siap${missing.length ? ` — tidak menemukan: ${missing.join(", ")}` : ""}.`,
      chip: "bg-orange-soft text-ink",
    };
  }
  if (state === "offline") {
    return {
      dot: "bg-danger",
      short: "Offline",
      long: "Server offline",
      title: "Tidak bisa menghubungi backend. Jalankan FastAPI di port 8000 lalu muat ulang halaman.",
      chip: "bg-orange-soft text-ink",
    };
  }
  return {
    dot: "bg-ink/30 animate-pulse",
    short: "Cek...",
    long: "Memeriksa server",
    title: "Sedang memeriksa status server...",
    chip: "bg-white text-ink",
  };
}

export function Navbar() {
  const [open, setOpen] = useState(false);
  const { state, health } = useServerStatus();
  const details = statusDetails(state, health);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-50 border-b-[3px] border-ink bg-cream/95 backdrop-blur-md">
      <div className="shell flex h-[72px] items-center justify-between gap-3">
        <Logo />

        <nav aria-label="Navigasi utama" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-2 font-mono text-[12px] font-bold uppercase tracking-[0.1em] text-ink/75 transition-colors hover:bg-white hover:text-ink"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <span
            title={details.title}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border-2 border-ink px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] shadow-brutal-sm",
              details.chip,
            )}
          >
            <span className={cn("h-2 w-2 shrink-0 rounded-full border border-ink", details.dot)} aria-hidden="true" />
            <span className="sm:hidden">{details.short}</span>
            <span className="hidden sm:inline">{details.long}</span>
            <span className="sr-only">Status server: {details.long}</span>
          </span>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              focusUrlInput();
            }}
            className="btn-pop hidden items-center gap-1.5 rounded-lg border-2 border-ink bg-lime px-3.5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-ink shadow-brutal-sm md:inline-flex"
          >
            Mulai unduh
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label={open ? "Tutup menu navigasi" : "Buka menu navigasi"}
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen((value) => !value)}
            className="btn-pop flex h-10 w-10 items-center justify-center rounded-lg border-2 border-ink bg-white shadow-brutal-sm lg:hidden"
          >
            {open ? (
              <X className="h-5 w-5" strokeWidth={2.8} aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" strokeWidth={2.8} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {open ? (
        <div id="mobile-nav" className="border-t-[3px] border-ink bg-cream lg:hidden">
          <nav aria-label="Navigasi seluler" className="shell flex flex-col gap-1.5 py-4">
            {NAV_LINKS.map((link, index) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="flex items-center justify-between rounded-xl border-2 border-ink bg-white px-4 py-3 font-mono text-sm font-bold uppercase tracking-[0.08em] shadow-brutal-sm"
              >
                <span>{link.label}</span>
                <span className="font-mono text-[10px] text-ink/40">0{index + 1}</span>
              </a>
            ))}
            <a
              href="#faq"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl border-2 border-ink bg-white px-4 py-3 font-mono text-sm font-bold uppercase tracking-[0.08em] shadow-brutal-sm"
            >
              <span>FAQ</span>
              <span className="font-mono text-[10px] text-ink/40">05</span>
            </a>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                focusUrlInput();
              }}
              className="btn-pop mt-2 flex items-center justify-center gap-2 rounded-xl border-2 border-ink bg-lime px-4 py-3.5 font-display text-base font-bold uppercase tracking-wide shadow-brutal"
            >
              Mulai unduh
              <ArrowUpRight className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
            </button>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
