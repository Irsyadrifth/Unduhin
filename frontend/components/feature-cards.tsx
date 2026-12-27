"use client";

import { ArrowUpRight, Film, Music2, Video, Wrench } from "lucide-react";
import { cn } from "@/lib/format";
import type { DownloadMode } from "@/lib/types";
import { useDownloader } from "./downloader-provider";
import { focusUrlInput, scrollToId } from "./ui";

interface FeatureCard {
  index: string;
  title: string;
  description: string;
  foot: string;
  icon: typeof Video;
  className: string;
  iconClassName: string;
  tagClassName: string;
  action: { type: "mode"; mode: DownloadMode } | { type: "tools" };
}

const CARDS: FeatureCard[] = [
  {
    index: "01",
    title: "Video MP4",
    description: "Unduh video jernih hingga 1080p, langsung jadi MP4 yang siap diputar di mana saja.",
    foot: "360p – 1080p",
    icon: Video,
    className: "bg-lime text-ink",
    iconClassName: "bg-white text-ink",
    tagClassName: "bg-white/70 text-ink",
    action: { type: "mode", mode: "video" },
  },
  {
    index: "02",
    title: "Audio",
    description: "Ekstrak suara ke MP3, WAV, atau M4A. Pilih bitrate sesuai kebutuhanmu.",
    foot: "MP3 · WAV · M4A",
    icon: Music2,
    className: "bg-violet text-white",
    iconClassName: "bg-white text-violet",
    tagClassName: "bg-ink/30 text-white",
    action: { type: "mode", mode: "audio" },
  },
  {
    index: "03",
    title: "GIF Maker",
    description: "Potong momen lucu lalu jadikan GIF. Atur FPS dan lebar sesukamu.",
    foot: "Maks. 30 detik",
    icon: Film,
    className: "bg-orange text-ink",
    iconClassName: "bg-white text-ink",
    tagClassName: "bg-white/60 text-ink",
    action: { type: "mode", mode: "gif" },
  },
  {
    index: "04",
    title: "Tools Ekstra",
    description: "Konverter lokal, trimmer, subtitle .vtt, dan thumbnail resolusi tertinggi.",
    foot: "4 tools dalam 1",
    icon: Wrench,
    className: "bg-white text-ink",
    iconClassName: "bg-pink text-ink",
    tagClassName: "bg-cream text-ink",
    action: { type: "tools" },
  },
];

export function FeatureCards() {
  const { info, selectMode, url, processUrl, infoLoading } = useDownloader();

  const handleCard = (card: FeatureCard) => {
    if (card.action.type === "tools") {
      scrollToId("converter");
      return;
    }
    selectMode(card.action.mode);
    if (info) {
      scrollToId("preview");
      return;
    }
    if (url.trim() && !infoLoading) {
      void processUrl();
      return;
    }
    focusUrlInput();
  };

  return (
    <section aria-label="Fitur utama" className="border-b-[3px] border-ink bg-cream py-10 sm:py-12">
      <div className="shell grid gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-4">
        {CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={() => handleCard(card)}
              className={cn(
                "group relative flex flex-col rounded-2xl border-[3px] border-ink p-5 text-left shadow-brutal-md transition-all duration-150",
                "hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-brutal-lg active:translate-x-1 active:translate-y-1 active:shadow-brutal-sm",
                card.className,
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <span
                  className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-xl border-2 border-ink shadow-brutal-sm transition-transform duration-200 group-hover:-rotate-6",
                    card.iconClassName,
                  )}
                >
                  <Icon className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
                </span>
                <span
                  className={cn(
                    "rounded-md border-2 border-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em]",
                    card.tagClassName,
                  )}
                >
                  {card.index}
                </span>
              </div>

              <h3 className="mt-5 text-2xl leading-none">{card.title}</h3>
              <p className="mt-2 flex-1 text-sm font-medium leading-relaxed opacity-80">
                {card.description}
              </p>

              <span className="mt-4 flex items-center justify-between gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.1em]">
                {card.foot}
                <ArrowUpRight
                  className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  strokeWidth={2.8}
                  aria-hidden="true"
                />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
