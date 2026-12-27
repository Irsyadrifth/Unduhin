"use client";

import { Sparkles } from "lucide-react";
import { Marquee } from "./ui";

const TICKER_ITEMS = [
  "Satu link. Semua format. Beres.",
  "Tanpa login",
  "Gratis",
  "MP4 · MP3 · WAV · M4A · GIF",
  "Subtitle .VTT",
  "Thumbnail HD",
  "Potong klip",
  "Konversi lokal",
  "File dihapus otomatis",
];

/** Thin black ticker above the sticky navbar. */
export function TopTicker() {
  return (
    <div className="flex h-9 items-center overflow-hidden border-b-2 border-ink bg-ink text-white">
      <Marquee fast>
        {TICKER_ITEMS.map((item, index) => (
          <span
            key={`${item}-${index}`}
            className="flex items-center gap-3 pr-3 font-mono text-[10px] font-bold uppercase tracking-[0.18em] sm:text-[11px]"
          >
            <span className={index % 3 === 0 ? "text-lime" : "text-white"}>{item}</span>
            <Sparkles className="h-3 w-3 shrink-0 text-violet" strokeWidth={2.6} aria-hidden="true" />
          </span>
        ))}
      </Marquee>
    </div>
  );
}
