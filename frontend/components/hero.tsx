"use client";

import { useRef, type CSSProperties, type KeyboardEvent } from "react";
import {
  ArrowRight,
  Check,
  ClipboardPaste,
  Film,
  Link2,
  LoaderCircle,
  Music2,
  ShieldCheck,
  Sparkles,
  Video,
  Zap,
} from "lucide-react";
import { extractUrlFromText } from "@/lib/format";
import { useDownloader } from "./downloader-provider";
import { useToast } from "./providers";

const SAMPLES = [
  { label: "Video YouTube", icon: Video, url: "https://www.youtube.com/watch?v=jNQXAC9IVRw" },
  { label: "MP3 langsung", icon: Music2, url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3" },
  { label: "MP4 pendek", icon: Film, url: "https://download.samplelib.com/mp4/sample-5s.mp4" },
];

const TRUST_POINTS = ["Tanpa login & registrasi", "Tanpa watermark", "File dihapus otomatis"];

export function Hero() {
  const { url, changeUrl, processUrl, infoLoading } = useDownloader();
  const { toast } = useToast();
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const handlePaste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        toast({
          title: "Clipboard kosong",
          description: "Salin link media dulu, lalu tekan Tempel lagi.",
          variant: "info",
        });
        inputRef.current?.focus();
        return;
      }
      changeUrl(extractUrlFromText(text) ?? text);
      inputRef.current?.focus();
    } catch {
      toast({
        title: "Clipboard tidak bisa dibaca",
        description: "Izin clipboard ditolak browser. Tempel manual dengan Ctrl + V, ya.",
        variant: "error",
      });
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      if (!infoLoading) void processUrl();
    }
  };

  const useSample = (sampleUrl: string) => {
    if (infoLoading) return;
    changeUrl(sampleUrl);
    void processUrl(sampleUrl);
  };

  return (
    <section
      id="tempel"
      className="relative scroll-mt-24 overflow-hidden border-b-[3px] border-ink bg-cream bg-grid"
    >
      {/* decorative shapes */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 top-10 hidden h-24 w-24 rotate-12 rounded-2xl border-[3px] border-ink bg-orange-soft lg:block"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-10 left-[42%] hidden h-10 w-10 -rotate-12 rounded-lg border-[3px] border-ink bg-violet lg:block"
      />

      <div className="shell relative grid items-center gap-14 pb-16 pt-12 sm:pt-16 lg:grid-cols-[1.04fr_0.96fr] lg:gap-10 lg:pb-24 lg:pt-20">
        {/* ---------------------------------------------------------------- copy */}
        <div className="relative z-10">
          <span className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-violet px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-white shadow-brutal-sm">
            <Sparkles className="h-3.5 w-3.5 text-lime" strokeWidth={2.5} aria-hidden="true" />
            All-in-one media toolkit
          </span>

          <h1 className="mt-6 text-balance text-[46px] font-bold leading-[0.94] tracking-[-0.05em] sm:text-[68px] lg:text-[66px] xl:text-[84px]">
            Satu link.
            <br />
            Semua format.
            <br />
            <span className="mt-2 inline-block -rotate-1 rounded-xl border-[3px] border-ink bg-lime px-3 pb-2 pt-0.5 shadow-brutal-md sm:px-4">
              Beres.
            </span>
          </h1>

          <p className="mt-6 max-w-xl text-pretty text-base font-medium leading-relaxed text-ink/75 sm:text-lg">
            Unduh video, audio, atau GIF dari media publik non-DRM — lalu potong klip, konversi
            file lokal, dan ambil subtitle atau thumbnail. Semua di satu tempat, tanpa login.
          </p>

          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2.5">
            {TRUST_POINTS.map((point) => (
              <li key={point} className="flex items-center gap-2 text-sm font-semibold text-ink/85">
                <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-ink bg-lime">
                  <Check className="h-3 w-3" strokeWidth={3.2} aria-hidden="true" />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>

        {/* ---------------------------------------------------------------- url panel */}
        <div className="relative">
          <div
            aria-hidden="true"
            className="sticker-float absolute -right-3 -top-8 z-20 hidden h-20 w-20 flex-col items-center justify-center rounded-full border-[3px] border-ink bg-orange text-center font-display text-[15px] font-bold leading-[1.05] text-ink shadow-brutal sm:flex lg:-right-6"
            style={{ "--sticker-rotate": "10deg" } as CSSProperties}
          >
            <span>100%</span>
            <span>GRATIS</span>
          </div>

          <div
            aria-hidden="true"
            className="sticker-float absolute -bottom-5 -left-3 z-20 hidden items-center gap-1.5 rounded-lg border-[3px] border-ink bg-lime px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-ink shadow-brutal md:flex"
            style={{ "--sticker-rotate": "-4deg" } as CSSProperties}
          >
            <Zap className="h-3.5 w-3.5" strokeWidth={3} />
            Tanpa login
          </div>

          <div className="relative rounded-2xl border-[3px] border-ink bg-paper shadow-brutal-xl">
            {/* window chrome */}
            <div className="flex items-center justify-between gap-3 rounded-t-[13px] border-b-[3px] border-ink bg-ink px-4 py-3">
              <span className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-lime">
                <span className="h-2 w-2 animate-pulse rounded-full bg-lime" aria-hidden="true" />
                Tempel &amp; proses
              </span>
              <span className="flex items-center gap-1.5" aria-hidden="true">
                <span className="h-3 w-3 rounded-[3px] border border-white/70 bg-orange" />
                <span className="h-3 w-3 rounded-[3px] border border-white/70 bg-lime" />
                <span className="h-3 w-3 rounded-[3px] border border-white/70 bg-violet" />
              </span>
            </div>

            <div className="p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="url-input"
                  className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ink/60"
                >
                  Link media
                </label>
                <button
                  type="button"
                  onClick={() => void handlePaste()}
                  className="btn-pop inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-lime px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] shadow-brutal-sm"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden="true" />
                  Tempel
                </button>
              </div>

              <textarea
                id="url-input"
                ref={inputRef}
                value={url}
                onChange={(event) => changeUrl(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={3}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                placeholder="https://www.youtube.com/watch?v=..."
                aria-describedby="url-help"
                className="mt-2 block w-full resize-none rounded-xl border-[3px] border-ink bg-white px-4 py-3.5 font-mono text-sm font-medium leading-relaxed shadow-brutal-sm transition-shadow placeholder:text-ink/35 focus:shadow-brutal md:text-[15px]"
              />

              <p id="url-help" className="mt-2 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-ink/45">
                Tips: tekan Ctrl + Enter untuk langsung memproses
              </p>

              <button
                type="button"
                onClick={() => void processUrl()}
                disabled={infoLoading}
                className="btn-pop group mt-3 flex w-full items-center justify-center gap-2.5 rounded-xl border-[3px] border-ink bg-violet px-5 py-4 font-display text-base font-bold uppercase tracking-wide text-white shadow-brutal-md disabled:cursor-wait disabled:opacity-70 sm:text-lg"
              >
                {infoLoading ? (
                  <>
                    <LoaderCircle className="h-5 w-5 animate-spin" strokeWidth={2.6} aria-hidden="true" />
                    Memeriksa link...
                  </>
                ) : (
                  <>
                    <Link2 className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
                    Proses link
                    <ArrowRight
                      className="h-5 w-5 transition-transform duration-150 group-hover:translate-x-1"
                      strokeWidth={2.8}
                      aria-hidden="true"
                    />
                  </>
                )}
              </button>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/50">
                  Coba contoh:
                </span>
                {SAMPLES.map((sample) => {
                  const Icon = sample.icon;
                  return (
                    <button
                      key={sample.url}
                      type="button"
                      disabled={infoLoading}
                      onClick={() => useSample(sample.url)}
                      className="btn-pop inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-white px-3 py-1.5 font-mono text-[11px] font-semibold text-ink shadow-brutal-sm transition-colors hover:bg-lime/40 disabled:cursor-wait disabled:opacity-50"
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                      {sample.label}
                    </button>
                  );
                })}
              </div>

              <p className="mt-4 flex items-start gap-2 text-xs font-medium leading-relaxed text-ink/55">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ink" strokeWidth={2.4} aria-hidden="true" />
                Hanya untuk media publik non-DRM. Link lokal/privat diblokir, dan file hasil
                dihapus otomatis setelah 30 menit.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
