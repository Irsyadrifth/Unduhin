"use client";

import { ArrowDownToLine, ArrowRight, Wand2 } from "lucide-react";
import { focusUrlInput } from "./ui";

const PERKS = ["Tanpa login", "Tanpa watermark", "File dihapus otomatis"];

export function CtaBand() {
  return (
    <section
      aria-labelledby="cta-heading"
      className="relative overflow-hidden border-b-[3px] border-ink bg-lime py-14 sm:py-16 lg:py-20"
    >
      {/* decorative neobrutalist shapes */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-8 top-8 h-24 w-24 rotate-12 rounded-2xl border-[3px] border-ink bg-violet"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 bottom-6 h-32 w-32 -rotate-12 rounded-[32px] border-[3px] border-ink bg-orange"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[18%] top-6 hidden h-10 w-10 rotate-12 rounded-lg border-[3px] border-ink bg-white lg:block"
      />

      <div className="shell relative">
        <div className="relative overflow-hidden rounded-2xl border-[3px] border-ink bg-lime px-5 py-10 shadow-brutal-lg sm:px-10 sm:py-12 lg:px-14 lg:py-14">
          <div className="grid items-center gap-8 lg:grid-cols-[1.25fr_0.75fr]">
              <div>
                <span className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-ink px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-lime shadow-brutal-sm">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-lime" aria-hidden="true" />
                  Siap dipakai sekarang
                </span>
                <h2
                  id="cta-heading"
                  className="mt-5 text-balance text-[36px] leading-[0.98] sm:text-5xl lg:text-6xl"
                >
                  Satu link.
                  <br />
                  Semua format.
                  <br />
                  <span className="relative inline-block">
                    <span className="relative z-10 text-white [text-shadow:3px_3px_0_#0A0A0A]">
                      Beres.
                    </span>
                    <span
                      aria-hidden="true"
                      className="absolute -inset-x-1 bottom-1 z-0 h-4 -rotate-1 bg-ink sm:h-5"
                    />
                  </span>
                </h2>
                <p className="mt-5 max-w-xl text-pretty text-base font-medium leading-relaxed text-ink/75 sm:text-lg">
                  Mulai dari video YouTube favorit, rekaman rapat, sampai file di galeri ponsel.
                  Unduhin merapikannya jadi format yang kamu butuhkan — cepat, aman, dan tanpa ribet.
                </p>

                <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    onClick={focusUrlInput}
                    className="btn-pop inline-flex items-center justify-center gap-2.5 rounded-xl border-[3px] border-ink bg-violet px-6 py-4 font-display text-base font-bold uppercase tracking-wide text-white shadow-brutal-md transition-colors hover:bg-violet-dark sm:text-lg"
                  >
                    <ArrowDownToLine className="h-5 w-5" strokeWidth={2.8} aria-hidden="true" />
                    Mulai unduh sekarang
                    <ArrowRight className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
                  </button>
                  <a
                    href="#converter"
                    className="btn-pop inline-flex items-center justify-center gap-2.5 rounded-xl border-[3px] border-ink bg-white px-6 py-4 font-display text-base font-bold uppercase tracking-wide text-ink shadow-brutal-md hover:bg-cream sm:text-lg"
                  >
                    <Wand2 className="h-5 w-5 text-violet" strokeWidth={2.6} aria-hidden="true" />
                    Konversi file lokal
                  </a>
                </div>

                <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2">
                  {PERKS.map((perk) => (
                    <li
                      key={perk}
                      className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-ink/70"
                    >
                      <span className="h-2 w-2 rounded-full border border-ink bg-white" aria-hidden="true" />
                      {perk}
                    </li>
                  ))}
                </ul>
              </div>

              {/* right sticker stack */}
              <div className="relative hidden min-h-[260px] lg:block" aria-hidden="true">
                <div className="absolute right-6 top-0 w-[230px] rotate-3 rounded-2xl border-[3px] border-ink bg-white p-4 shadow-brutal-lg">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-ink bg-violet text-white">
                      <ArrowDownToLine className="h-4 w-4" strokeWidth={2.8} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="h-2.5 w-24 rounded-full bg-ink/80" />
                      <div className="mt-1.5 h-2 w-16 rounded-full bg-ink/20" />
                    </div>
                  </div>
                  <div className="mt-3.5 flex items-center justify-between rounded-lg border-2 border-ink bg-lime px-2.5 py-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
                      Video 1080p · MP4
                    </span>
                    <span className="font-mono text-[10px] font-bold">✓</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between rounded-lg border-2 border-ink bg-cream px-2.5 py-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
                      Audio 320 · MP3
                    </span>
                    <span className="font-mono text-[10px] font-bold">✓</span>
                  </div>
                </div>

                <div className="absolute -left-1 bottom-2 w-[190px] -rotate-6 rounded-xl border-[3px] border-ink bg-orange px-4 py-3 shadow-brutal-md">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-ink/70">
                    Progres
                  </p>
                  <p className="mt-0.5 font-display text-2xl font-bold leading-none">100%</p>
                  <div className="mt-2 h-3 overflow-hidden rounded-md border-2 border-ink bg-white">
                    <div className="h-full w-full bg-violet" />
                  </div>
                </div>

                <span className="absolute -right-1 bottom-14 rotate-12 rounded-md border-2 border-ink bg-violet px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-lime shadow-brutal-sm">
                  Tanpa login!
                </span>
              </div>
            </div>
          </div>
        </div>
    </section>
  );
}
