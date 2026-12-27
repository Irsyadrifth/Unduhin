"use client";

import { Info, RotateCcw, Scissors, Timer } from "lucide-react";
import { cn, formatDuration } from "@/lib/format";
import { useDownloader } from "./downloader-provider";
import { DualRange, TimeField } from "./range-slider";

/**
 * Mini trimmer that lives inside the download preview card. Lets the user pick
 * a clip range (seconds, tenths precision) before downloading video/audio/GIF.
 */
export function RemoteTrimEditor() {
  const {
    info,
    mode,
    trimEnabled,
    setTrimEnabled,
    trimStart,
    trimEnd,
    setTrimRange,
    isLocked,
  } = useDownloader();

  if (!info) return null;

  const duration = info.duration;
  const limits = info.limits;
  const isGif = mode === "gif";
  const clipLimit = isGif
    ? Math.min(limits.max_clip_seconds, limits.max_gif_seconds)
    : limits.max_clip_seconds;
  const sliderMax = duration != null ? Math.max(duration, 1) : Math.max(600, Math.ceil(trimEnd), Math.ceil(trimStart));
  const clip = Math.max(0, trimEnd - trimStart);
  const clipOver = clip > clipLimit + 0.001;
  const presets = isGif ? [5, 10, 15, 30] : [5, 10, 15];
  const limitText = isGif
    ? `maks ${limits.max_gif_seconds} detik`
    : `maks ${Math.round(limits.max_clip_seconds / 60)} menit`;

  const applyPreset = (seconds: number) => {
    const maxEnd = duration != null ? Math.min(duration, clipLimit) : clipLimit;
    const length = Math.min(seconds, maxEnd);
    if (length < 0.5) return;
    let start = Math.min(trimStart, maxEnd - length);
    // If the current start leaves no room, snap to the start of the media.
    if (start + length > maxEnd + 0.001) start = 0;
    setTrimRange(Math.max(0, start), Math.min(maxEnd, Math.max(0, start) + length));
  };

  const selectFullRange = () => {
    if (duration != null) {
      setTrimRange(0, Math.min(duration, clipLimit));
    } else {
      setTrimRange(0, Math.min(30, clipLimit));
    }
  };

  return (
    <div className="mt-4 rounded-xl border-2 border-ink bg-cream p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-lime shadow-brutal-sm">
            <Scissors className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
          </span>
          <div>
            <p id="trim-switch-label" className="text-sm font-bold leading-tight sm:text-[15px]">
              Potong klip dulu
            </p>
            <p className="mt-0.5 text-xs font-medium leading-snug text-ink/60">
              {isGif
                ? `Pilih momen terbaik untuk GIF (${limitText}).`
                : `Ambil bagian tertentu saja (${limitText}).`}
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={trimEnabled}
          aria-labelledby="trim-switch-label"
          disabled={isLocked}
          onClick={() => setTrimEnabled(!trimEnabled)}
          className={cn(
            "relative mt-0.5 h-7 w-12 shrink-0 rounded-full border-2 border-ink transition-colors duration-150",
            trimEnabled ? "bg-lime" : "bg-white",
            isLocked && "cursor-not-allowed opacity-60",
          )}
        >
          <span
            className={cn(
              "absolute top-1/2 block h-4 w-4 -translate-y-1/2 rounded-full border-2 border-ink bg-ink transition-[left] duration-150",
              trimEnabled ? "left-[23px]" : "left-[3px]",
            )}
            aria-hidden="true"
          />
          <span className="sr-only">{trimEnabled ? "Nonaktifkan potong klip" : "Aktifkan potong klip"}</span>
        </button>
      </div>

      {trimEnabled ? (
        <div className="fade-up mt-4 rounded-xl border-2 border-ink bg-white p-3.5 shadow-brutal-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
              Rentang klip
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border-2 border-ink px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums",
                clipOver ? "bg-orange-soft" : "bg-lime",
              )}
            >
              <Timer className="h-3 w-3" strokeWidth={2.8} aria-hidden="true" />
              Durasi klip {formatDuration(clip, true)}
            </span>
          </div>

          <DualRange
            className="mt-2"
            min={0}
            max={sliderMax}
            step={0.1}
            minSpan={0.5}
            start={trimStart}
            end={trimEnd}
            disabled={isLocked}
            onChange={setTrimRange}
            endLabel={isGif ? `Waktu selesai klip (maksimal ${limits.max_gif_seconds} detik)` : "Waktu selesai klip"}
          />

          <div className="mt-1.5 flex items-end gap-2">
            <TimeField
              label="Mulai"
              value={trimStart}
              min={0}
              max={Math.max(0, trimEnd - 0.5)}
              disabled={isLocked}
              onCommit={(value) => setTrimRange(value, trimEnd)}
            />
            <span className="pb-2.5 font-mono text-xs font-bold text-ink/35" aria-hidden="true">
              →
            </span>
            <TimeField
              label="Selesai"
              value={trimEnd}
              min={Math.min(trimStart + 0.5, sliderMax)}
              max={sliderMax}
              disabled={isLocked}
              onCommit={(value) => setTrimRange(trimStart, value)}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-ink/50">
              Cepat
            </span>
            {presets.map((seconds) => {
              const disabled = isLocked || seconds > clipLimit || (duration != null && duration < 0.5);
              return (
                <button
                  key={seconds}
                  type="button"
                  disabled={disabled}
                  onClick={() => applyPreset(seconds)}
                  className="btn-pop rounded-md border-2 border-ink bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wide shadow-brutal-sm transition-colors hover:bg-lime/40 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
                >
                  {seconds} dtk
                </button>
              );
            })}
            <button
              type="button"
              disabled={isLocked}
              onClick={selectFullRange}
              className="btn-pop ml-auto inline-flex items-center gap-1 rounded-md border-2 border-ink bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wide shadow-brutal-sm transition-colors hover:bg-violet-soft disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={2.8} aria-hidden="true" />
              {duration != null ? "Pilih semua" : "30 dtk awal"}
            </button>
          </div>

          {duration == null ? (
            <p className="mt-3 flex items-start gap-1.5 text-[11px] font-medium leading-relaxed text-ink/55">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
              Durasi sumber tidak terbaca dari metadata. Atur waktu mulai dan selesai secara manual
              (maksimal {Math.round(limits.max_clip_seconds / 60)} menit).
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
