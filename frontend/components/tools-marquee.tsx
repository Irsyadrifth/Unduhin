"use client";

import { Sparkles } from "lucide-react";
import { cn } from "@/lib/format";
import { Marquee } from "./ui";

const ITEMS: Array<{ label: string; className: string }> = [
  { label: "MP4 → MP3", className: "text-lime" },
  { label: "MOV → MP4", className: "text-white" },
  { label: "VIDEO → GIF", className: "text-orange" },
  { label: "WEBP → PNG", className: "text-lime" },
  { label: "TRIM KLIP", className: "text-white" },
  { label: "SUBTITLE .VTT", className: "text-lime" },
  { label: "THUMBNAIL HD", className: "text-white" },
  { label: "TANPA WATERMARK", className: "text-orange" },
  { label: "TANPA LOGIN", className: "text-lime" },
  { label: "KONVERSI LOKAL", className: "text-white" },
];

/** Black band between the downloader and the local tools. */
export function ToolsMarquee() {
  return (
    <section aria-label="Format dan alat yang didukung" className="overflow-hidden bg-ink py-4 sm:py-5">
      <Marquee>
        {ITEMS.map((item) => (
          <span
            key={item.label}
            className={cn(
              "flex items-center gap-5 pr-5 font-display text-2xl font-bold uppercase leading-none tracking-[-0.03em] sm:gap-7 sm:pr-7 sm:text-3xl lg:text-[40px]",
              item.className,
            )}
          >
            {item.label}
            <Sparkles className="h-5 w-5 shrink-0 text-violet sm:h-6 sm:w-6" strokeWidth={2.4} aria-hidden="true" />
          </span>
        ))}
      </Marquee>
    </section>
  );
}
