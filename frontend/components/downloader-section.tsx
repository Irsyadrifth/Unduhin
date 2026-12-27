"use client";

import { cn } from "@/lib/format";
import { PreviewCard } from "./preview-card";
import { SectionHeader } from "./ui";

const CHIPS = ["Hingga 1080p", "MP3 · WAV · M4A", "GIF 30 dtk", "Subtitle .VTT"];

export function DownloaderSection() {
  return (
    <section
      id="downloader"
      className="relative scroll-mt-20 overflow-hidden border-b-[3px] border-ink bg-white bg-dots py-16 sm:py-20 lg:py-24"
    >
      <div className="shell relative">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            tag="01 — Downloader"
            tagClassName="bg-violet text-white"
            title={
              <>
                Tempel link. Pilih format. <span className="text-violet">Unduh.</span>
              </>
            }
            description="Masukkan link media publik, lalu pilih mau jadi video MP4, audio, atau GIF. Atur kualitas, potong klip kalau perlu, dan unduhan berjalan otomatis di latar belakang."
          />
          <div className="flex shrink-0 flex-wrap gap-2 lg:max-w-[280px] lg:justify-end lg:pb-2">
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

        <PreviewCard />
      </div>
    </section>
  );
}
