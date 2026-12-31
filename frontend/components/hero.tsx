"use client";

import { Check, Sparkles } from "lucide-react";
import { cn } from "@/lib/format";
import { PreviewCard } from "./preview-card";
import { UrlPanel } from "./url-panel";

const TRUST_POINTS = ["Tanpa login & registrasi", "Tanpa watermark", "File dihapus otomatis"];

const CHIPS = ["Hingga 1080p", "MP3 · WAV · M4A", "GIF 30 dtk", "Subtitle .VTT"];

export function Hero() {
  return (
    <section
      id="tempel"
      className="relative overflow-x-clip border-b-[3px] border-ink bg-cream bg-grid"
    >
      {/* decorative shapes */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 top-10 hidden h-24 w-24 rotate-12 rounded-2xl border-[3px] border-ink bg-orange-soft lg:block"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-[46%] top-8 hidden h-9 w-9 -rotate-12 rounded-lg border-[3px] border-ink bg-violet lg:block"
      />

      <div className="shell relative pb-16 pt-12 sm:pt-14 lg:pb-20 lg:pt-16">
        {/* ---------------------------------------------------------------- intro */}
        <div className="grid items-center gap-8 lg:grid-cols-[1.06fr_0.94fr] lg:gap-12">
          <div className="relative z-10">
            <span className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-violet px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-white shadow-brutal-sm">
              <Sparkles className="h-3.5 w-3.5 text-lime" strokeWidth={2.5} aria-hidden="true" />
              All-in-one media toolkit
            </span>

            <h1 className="mt-5 text-balance text-[44px] font-bold leading-[0.94] tracking-[-0.05em] sm:text-[60px] lg:text-[64px] xl:text-[74px]">
              Satu link.
              <br />
              Semua format.
              <br />
              <span className="mt-2 inline-block -rotate-1 rounded-xl border-[3px] border-ink bg-lime px-3 pb-2 pt-0.5 shadow-brutal-md sm:px-4">
                Beres.
              </span>
            </h1>
          </div>

          <div className="relative z-10 lg:pb-2">
            <p className="max-w-xl text-pretty text-base font-medium leading-relaxed text-ink/75 sm:text-lg">
              Unduh video, audio, atau GIF dari media publik non-DRM — lalu potong klip, konversi
              file lokal, dan ambil subtitle atau thumbnail. Semua di satu tempat, tanpa login.
            </p>

            <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2.5">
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
        </div>

        {/* ---------------------------------------------------------------- workspace */}
        <div id="downloader" className="relative mt-10 scroll-mt-24 sm:mt-12">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <span className="section-tag bg-violet text-white">01 — Downloader</span>
            <div className="flex flex-wrap gap-2">
              {CHIPS.map((chip, index) => (
                <span
                  key={chip}
                  className={cn(
                    "rounded-md border-2 border-ink px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] shadow-brutal-sm",
                    index % 2 === 0 ? "bg-lime text-ink" : "bg-white text-ink",
                  )}
                >
                  {chip}
                </span>
              ))}
            </div>
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
            <div className="self-start lg:sticky lg:top-24">
              <UrlPanel />
            </div>
            <div className="min-w-0">
              <PreviewCard />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
