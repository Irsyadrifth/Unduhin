"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownToLine,
  Calendar,
  Check,
  CircleCheck,
  Clock,
  Eye,
  Film,
  Globe,
  Heart,
  ImageDown,
  Info,
  Link2,
  LoaderCircle,
  Lock,
  MonitorPlay,
  Music2,
  ShieldCheck,
  Sparkles,
  Subtitles,
  User,
  Video,
} from "lucide-react";
import {
  cn,
  formatCompactNumber,
  formatDateID,
  formatDuration,
  formatDurationLong,
} from "@/lib/format";
import type {
  AudioBitrate,
  AudioFormat,
  DownloadMode,
  GifFps,
  GifWidth,
  MediaInfo,
  SubtitleTrack,
  VideoQuality,
} from "@/lib/types";
import { useDownloader, type ExtractRequest } from "./downloader-provider";
import { JobPanel } from "./job-panel";
import { RemoteTrimEditor } from "./trim-editor";
import { PillButton, ProgressBar, focusUrlInput } from "./ui";

const FORMAT_TAGS = ["MP4", "MP3", "WAV", "M4A", "GIF", "VTT", "JPG"];

const MODE_TABS: Array<{ id: DownloadMode; label: string; hint: string; icon: typeof Video }> = [
  { id: "video", label: "Video", hint: "360p–1080p", icon: Video },
  { id: "audio", label: "Audio", hint: "MP3/WAV/M4A", icon: Music2 },
  { id: "gif", label: "GIF", hint: "10–20 fps", icon: Film },
];

const QUALITY_OPTIONS: Array<{ value: VideoQuality; label: string; sub: string }> = [
  { value: 360, label: "360p", sub: "SD" },
  { value: 480, label: "480p", sub: "SD+" },
  { value: 720, label: "720p", sub: "HD" },
  { value: 1080, label: "1080p", sub: "Full HD" },
];

const AUDIO_FORMATS: Array<{ value: AudioFormat; label: string }> = [
  { value: "mp3", label: "MP3" },
  { value: "wav", label: "WAV" },
  { value: "m4a", label: "M4A" },
];

const AUDIO_BITRATES: AudioBitrate[] = [128, 192, 320];

const GIF_FPS_OPTIONS: Array<{ value: GifFps; label: string; sub: string }> = [
  { value: 10, label: "10 fps", sub: "Hemat" },
  { value: 15, label: "15 fps", sub: "Seimbang" },
  { value: 20, label: "20 fps", sub: "Halus" },
];

const GIF_WIDTH_OPTIONS: GifWidth[] = [320, 480, 640];

function trackKey(track: SubtitleTrack): string {
  return `${track.code}::${track.auto ? "auto" : "manual"}`;
}

/* -------------------------------------------------------------------------- empty */
function EmptyCard() {
  return (
    <div className="rounded-2xl border-[3px] border-ink bg-paper p-6 shadow-brutal-lg sm:p-8">
      <div className="grid items-center gap-8 md:grid-cols-[auto_1fr]">
        <div className="relative mx-auto w-fit">
          <span className="flex h-28 w-28 -rotate-3 items-center justify-center rounded-2xl border-[3px] border-ink bg-violet-soft shadow-brutal-md">
            <Link2 className="h-12 w-12 text-violet" strokeWidth={2.2} aria-hidden="true" />
          </span>
          <span className="absolute -bottom-3 -right-8 rotate-6 rounded-md border-2 border-ink bg-lime px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] shadow-brutal-sm">
            Siap tempel
          </span>
        </div>

        <div>
          <h3 className="text-balance text-2xl leading-tight sm:text-3xl">
            Preview media bakal muncul di sini.
          </h3>
          <p className="mt-2 max-w-xl text-sm font-medium leading-relaxed text-ink/65 sm:text-base">
            Tempel link media publik di panel link, lalu tekan <b>Proses link</b>. Kami akan
            menampilkan judul, thumbnail, dan pilihan format sebelum kamu mengunduh.
          </p>

          <ol className="mt-5 grid gap-2.5 sm:grid-cols-3">
            {[
              "Tempel link publik",
              "Pilih format & potong",
              "Klik unduh, file tersimpan",
            ].map((step, index) => (
              <li
                key={step}
                className="flex items-center gap-2.5 rounded-xl border-2 border-ink bg-white px-3 py-2.5 text-xs font-bold shadow-brutal-sm sm:text-[13px]"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-lime font-mono text-[11px] font-bold">
                  {index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/45">
              Format:
            </span>
            {FORMAT_TAGS.map((tag) => (
              <span
                key={tag}
                className="rounded-md border-2 border-ink bg-cream px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em]"
              >
                {tag}
              </span>
            ))}
          </div>

          <p className="mt-5 flex items-start gap-2 text-xs font-medium leading-relaxed text-ink/55">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ink" strokeWidth={2.4} aria-hidden="true" />
            Hanya untuk media publik non-DRM. Link ke alamat lokal/privat otomatis diblokir demi
            keamanan server.
          </p>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- loading */
function LoadingCard() {
  return (
    <div
      id="preview"
      className="fade-up scroll-mt-24 rounded-2xl border-[3px] border-ink bg-paper p-5 shadow-brutal-lg sm:p-6"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg border-2 border-ink bg-violet text-white shadow-brutal-sm">
          <LoaderCircle className="h-5 w-5 animate-spin" strokeWidth={2.6} aria-hidden="true" />
        </span>
        <div>
          <p className="text-base font-bold sm:text-lg">Mengintip isi link...</p>
          <p className="text-xs font-medium text-ink/55">
            Mengambil judul, durasi, dan format yang tersedia. Biasanya 2–6 detik.
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
        <div>
          <div className="skeleton aspect-video w-full rounded-xl border-[3px] border-ink" />
          <div className="skeleton mt-4 h-6 w-11/12 rounded-md" />
          <div className="skeleton mt-2 h-6 w-2/3 rounded-md" />
          <div className="mt-4 flex gap-2">
            <div className="skeleton h-7 w-24 rounded-md" />
            <div className="skeleton h-7 w-20 rounded-md" />
            <div className="skeleton h-7 w-28 rounded-md" />
          </div>
        </div>
        <div>
          <div className="skeleton h-4 w-24 rounded-md" />
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="skeleton h-[76px] rounded-xl" />
            <div className="skeleton h-[76px] rounded-xl" />
            <div className="skeleton h-[76px] rounded-xl" />
          </div>
          <div className="skeleton mt-5 h-4 w-28 rounded-md" />
          <div className="mt-3 grid grid-cols-4 gap-2">
            <div className="skeleton h-16 rounded-xl" />
            <div className="skeleton h-16 rounded-xl" />
            <div className="skeleton h-16 rounded-xl" />
            <div className="skeleton h-16 rounded-xl" />
          </div>
          <div className="skeleton mt-5 h-20 w-full rounded-xl" />
          <div className="skeleton mt-4 h-14 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- error */
function ErrorCard({ message }: { message: string }) {
  return (
    <div
      id="preview"
      role="alert"
      className="fade-up scroll-mt-24 rounded-2xl border-[3px] border-ink bg-orange-soft p-6 shadow-brutal-lg sm:p-8"
    >
      <div className="grid gap-5 md:grid-cols-[auto_1fr] md:items-start">
        <span className="flex h-16 w-16 -rotate-3 items-center justify-center rounded-2xl border-[3px] border-ink bg-orange shadow-brutal">
          <AlertTriangle className="h-8 w-8" strokeWidth={2.4} aria-hidden="true" />
        </span>
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-ink/55">
            Gagal memproses link
          </p>
          <h3 className="mt-1.5 text-balance text-2xl leading-tight sm:text-3xl">
            Link ini belum bisa diproses.
          </h3>
          <p className="mt-2 rounded-lg border-2 border-ink bg-white/70 px-3.5 py-2.5 text-sm font-semibold leading-relaxed">
            {message}
          </p>

          <ul className="mt-4 space-y-1.5 text-sm font-medium text-ink/75">
            {[
              "Pastikan link bisa dibuka tanpa login (publik, bukan privat atau berbayar).",
              "Hindari konten DRM, siaran langsung, atau premiere yang belum selesai.",
              "Jika server sumber sedang sibuk, ulangi beberapa saat lagi atau coba link lain.",
            ].map((tip) => (
              <li key={tip} className="flex items-start gap-2">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-ink" aria-hidden="true" />
                {tip}
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={focusUrlInput}
            className="btn-pop mt-5 inline-flex items-center gap-2 rounded-xl border-[3px] border-ink bg-violet px-4 py-3 font-display text-sm font-bold uppercase tracking-wide text-white shadow-brutal"
          >
            <Link2 className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
            Tempel link lain
          </button>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- pieces */
function ThumbnailImage({ src, title }: { src: string | null; title: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-ink text-lime">
        <Film className="h-14 w-14" strokeWidth={1.7} aria-hidden="true" />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={`Thumbnail: ${title}`}
      className="h-full w-full object-cover"
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

function ExtractorBlock({
  info,
  disabled,
  extractState,
  onExtract,
}: {
  info: MediaInfo;
  disabled: boolean;
  extractState: { label: string; progress: number; stage: string } | null;
  onExtract: (request: ExtractRequest) => void;
}) {
  const tracks = info.subtitles;
  const [selectedKey, setSelectedKey] = useState<string>("");
  const selected = tracks.find((track) => trackKey(track) === selectedKey) ?? tracks[0] ?? null;

  return (
    <div className="mt-4 rounded-xl border-2 border-ink bg-white p-3.5 shadow-brutal-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
          <Sparkles className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden="true" />
          Ambil juga
        </span>
        {extractState ? (
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-violet">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2.8} aria-hidden="true" />
            {Math.round(extractState.progress)}%
          </span>
        ) : (
          <span className="font-mono text-[10px] font-semibold text-ink/40">tanpa unduh ulang</span>
        )}
      </div>

      {extractState ? (
        <div className="mt-2.5" aria-live="polite">
          <p className="mb-1.5 truncate text-[11px] font-semibold text-ink/65">
            {extractState.label} — {extractState.stage}
          </p>
          <ProgressBar
            value={extractState.progress}
            tone="lime"
            className="h-3.5 rounded-md border-2"
            label="Progres ekstraksi"
          />
        </div>
      ) : null}

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onExtract({ kind: "thumbnail" })}
          className="btn-pop inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-lime px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-wide text-ink shadow-brutal-sm transition-colors hover:bg-lime-soft disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
        >
          <ImageDown className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden="true" />
          Thumbnail HD
        </button>

        {tracks.length > 0 && selected ? (
          <>
            <span className="hidden h-6 w-px bg-ink/15 sm:block" aria-hidden="true" />
            <select
              aria-label="Pilih bahasa subtitle"
              value={trackKey(selected)}
              disabled={disabled}
              onChange={(event) => setSelectedKey(event.target.value)}
              className="h-[34px] min-w-0 max-w-[180px] flex-1 rounded-lg border-2 border-ink bg-white px-2 font-mono text-[11px] font-bold shadow-brutal-sm disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
            >
              {tracks.map((track) => (
                <option key={trackKey(track)} value={trackKey(track)}>
                  {track.label}
                  {track.auto ? " (auto)" : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onExtract({
                  kind: "subtitle",
                  lang: selected.code,
                  auto: selected.auto,
                  label: selected.label,
                })
              }
              className="btn-pop inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-white px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-wide text-ink shadow-brutal-sm transition-colors hover:bg-violet-soft disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
            >
              <Subtitles className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden="true" />
              Ambil .VTT
            </button>
          </>
        ) : (
          <span className="text-[11px] font-medium text-ink/50">
            Subtitle tidak tersedia untuk media ini.
          </span>
        )}
      </div>
    </div>
  );
}

function ModeOptions() {
  const { info, mode, options, updateOption, isJobRunning, isLocked } = useDownloader();
  if (!info) return null;

  const disabled = isLocked || isJobRunning;

  if (mode === "video") {
    const heights = info.available_heights ?? [];
    const hasHeightInfo = heights.length > 0;
    return (
      <div className="fade-up">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
            Kualitas video
          </span>
          <span className="font-mono text-[10px] font-semibold text-ink/45">
            Output: MP4 · H.264 + AAC
          </span>
        </div>
        <div className="mt-2 grid grid-cols-4 gap-2" role="group" aria-label="Pilih kualitas video">
          {QUALITY_OPTIONS.map((quality) => {
            const available = !hasHeightInfo || heights.includes(quality.value);
            const selected = options.videoQuality === quality.value;
            const locked = disabled || !available;
            return (
              <button
                key={quality.value}
                type="button"
                aria-pressed={selected}
                disabled={locked}
                title={!available ? "Kualitas ini tidak tersedia untuk media tersebut" : undefined}
                onClick={() => updateOption("videoQuality", quality.value)}
                className={cn(
                  "btn-pop rounded-xl border-[3px] border-ink px-1 py-2.5 text-center transition-colors",
                  selected ? "bg-violet text-white" : "bg-white text-ink hover:bg-violet-soft/60",
                  locked ? "cursor-not-allowed shadow-none opacity-40" : "shadow-brutal-sm",
                )}
              >
                <span className="block font-display text-lg font-bold leading-none">
                  {quality.label}
                </span>
                <span
                  className={cn(
                    "mt-1 block font-mono text-[9px] font-bold uppercase tracking-[0.1em]",
                    selected ? "text-lime" : "text-ink/50",
                  )}
                >
                  {available ? quality.sub : "N/A"}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs font-medium leading-relaxed text-ink/55">
          Resolusi mengikuti sumber, maksimal {options.videoQuality}p. Video yang lebih kecil tidak
          akan diperbesar.
        </p>
      </div>
    );
  }

  if (mode === "audio") {
    const wav = options.audioFormat === "wav";
    return (
      <div className="fade-up space-y-3.5">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
            Format audio
          </span>
          <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="Pilih format audio">
            {AUDIO_FORMATS.map((format) => {
              const selected = options.audioFormat === format.value;
              return (
                <button
                  key={format.value}
                  type="button"
                  aria-pressed={selected}
                  disabled={disabled}
                  onClick={() => updateOption("audioFormat", format.value)}
                  className={cn(
                    "btn-pop inline-flex items-center justify-center gap-1.5 rounded-xl border-[3px] border-ink px-2 py-2.5 font-display text-base font-bold transition-colors",
                    selected ? "bg-violet text-white" : "bg-white text-ink hover:bg-violet-soft/60",
                    disabled ? "cursor-not-allowed shadow-none opacity-50" : "shadow-brutal-sm",
                  )}
                >
                  {selected ? <Check className="h-4 w-4 text-lime" strokeWidth={3} aria-hidden="true" /> : null}
                  {format.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs font-medium leading-relaxed text-ink/55">
            {wav
              ? "WAV menyimpan audio tanpa kompresi (PCM 16-bit, 44,1 kHz, stereo)."
              : "MP3 & M4A hemat ukuran. Bitrate lebih tinggi = suara lebih jernih."}
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
              Bitrate
            </span>
            <span className="font-mono text-[10px] font-semibold text-ink/45">
              {wav ? "Tidak berlaku untuk WAV" : `${options.audioBitrate} kbps`}
            </span>
          </div>
          <div className="mt-2 flex gap-2" role="group" aria-label="Pilih bitrate audio">
            {AUDIO_BITRATES.map((bitrate) => (
              <PillButton
                key={bitrate}
                selected={!wav && options.audioBitrate === bitrate}
                disabled={disabled || wav}
                onClick={() => updateOption("audioBitrate", bitrate)}
                className="flex-1 py-2.5"
              >
                {bitrate} kbps
              </PillButton>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fade-up space-y-3.5">
      <div>
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
          Frame rate
        </span>
        <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="Pilih frame rate GIF">
          {GIF_FPS_OPTIONS.map((option) => (
            <PillButton
              key={option.value}
              tone="orange"
              selected={options.gifFps === option.value}
              disabled={disabled}
              onClick={() => updateOption("gifFps", option.value)}
              className="flex-col py-2"
            >
              <span className="font-display text-base font-bold leading-none">{option.label}</span>
              <span className="text-[9px] font-bold uppercase opacity-60">{option.sub}</span>
            </PillButton>
          ))}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
            Lebar GIF
          </span>
          <span className="font-mono text-[10px] font-semibold text-ink/45">tanpa suara</span>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="Pilih lebar GIF">
          {GIF_WIDTH_OPTIONS.map((width) => (
            <PillButton
              key={width}
              tone="orange"
              selected={options.gifWidth === width}
              disabled={disabled}
              onClick={() => updateOption("gifWidth", width)}
              className="py-2.5"
            >
              {width} px
            </PillButton>
          ))}
        </div>
        <p className="mt-2 text-xs font-medium leading-relaxed text-ink/55">
          Tinggi mengikuti rasio video. GIF dibatasi {info.limits.max_gif_seconds} detik — aktifkan
          potong klip untuk memilih momennya.
        </p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- preview */
function MediaPreview({ info }: { info: MediaInfo }) {
  const {
    mode,
    selectMode,
    options,
    job,
    isJobRunning,
    trimEnabled,
    startMainJob,
    extractState,
    startExtraction,
    validationError,
  } = useDownloader();

  const busyWithExtraction = Boolean(extractState);
  const controlsLocked = isJobRunning || busyWithExtraction;
  const ctaDisabled = controlsLocked || Boolean(validationError);

  const ctaLabel =
    mode === "video"
      ? `Unduh video ${options.videoQuality}p`
      : mode === "audio"
        ? `Unduh audio ${options.audioFormat.toUpperCase()}`
        : "Buat GIF";

  const viewCount = formatCompactNumber(info.view_count);
  const likeCount = formatCompactNumber(info.like_count);
  const uploadDate = formatDateID(info.upload_date);
  const topHeight = info.available_heights.length
    ? Math.max(...info.available_heights)
    : info.max_height && info.max_height >= 360
      ? info.max_height
      : null;

  return (
    <div
      id="preview"
      className="fade-up scroll-mt-24 overflow-hidden rounded-2xl border-[3px] border-ink bg-paper shadow-brutal-lg"
    >
      {/* top chrome */}
      <div className="flex items-center justify-between gap-3 border-b-[3px] border-ink bg-ink px-4 py-2.5 text-white sm:px-5">
        <span className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-lime">
          <CircleCheck className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
          Media ditemukan
        </span>
        <button
          type="button"
          onClick={focusUrlInput}
          className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-white/75 underline decoration-white/40 underline-offset-4 transition-colors hover:text-lime"
        >
          Ganti link
        </button>
      </div>

      <div className="grid xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
        {/* ------------------------------------------------------------ left: media */}
        <div className="border-b-[3px] border-ink bg-cream/60 p-5 sm:p-6 xl:border-b-0 xl:border-r-[3px]">
          <div className="relative aspect-video overflow-hidden rounded-xl border-[3px] border-ink bg-ink shadow-brutal">
            <ThumbnailImage key={info.thumbnail ?? "none"} src={info.thumbnail} title={info.title} />

            <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-md border-2 border-ink bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] shadow-brutal-sm">
              <Globe className="h-3 w-3" strokeWidth={2.8} aria-hidden="true" />
              {info.platform}
            </span>

            <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-md border-2 border-ink bg-ink px-2 py-1 font-mono text-xs font-bold tabular-nums text-lime">
              <Clock className="h-3 w-3" strokeWidth={2.8} aria-hidden="true" />
              {info.duration != null ? formatDuration(info.duration) : "Durasi ?"}
            </span>
          </div>

          <h3 className="mt-4 text-pretty text-xl font-bold leading-tight sm:text-2xl">
            {info.title}
          </h3>

          <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-ink/60">
            <User className="h-4 w-4 shrink-0" strokeWidth={2.4} aria-hidden="true" />
            <span className="truncate">{info.uploader || "Kreator tidak diketahui"}</span>
          </p>

          {viewCount || likeCount || uploadDate || topHeight ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {viewCount ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border-2 border-ink bg-white px-2 py-1 font-mono text-[10px] font-bold text-ink/75">
                  <Eye className="h-3 w-3" strokeWidth={2.6} aria-hidden="true" />
                  {viewCount} tayangan
                </span>
              ) : null}
              {likeCount ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border-2 border-ink bg-white px-2 py-1 font-mono text-[10px] font-bold text-ink/75">
                  <Heart className="h-3 w-3" strokeWidth={2.6} aria-hidden="true" />
                  {likeCount} suka
                </span>
              ) : null}
              {uploadDate ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border-2 border-ink bg-white px-2 py-1 font-mono text-[10px] font-bold text-ink/75">
                  <Calendar className="h-3 w-3" strokeWidth={2.6} aria-hidden="true" />
                  {uploadDate}
                </span>
              ) : null}
              {topHeight ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border-2 border-ink bg-white px-2 py-1 font-mono text-[10px] font-bold text-ink/75">
                  <MonitorPlay className="h-3 w-3" strokeWidth={2.6} aria-hidden="true" />
                  Hingga {Math.min(topHeight, 1080)}p
                </span>
              ) : null}
            </div>
          ) : null}

          <ExtractorBlock
            key={info.url}
            info={info}
            disabled={controlsLocked}
            extractState={extractState}
            onExtract={(request) => void startExtraction(request)}
          />
        </div>

        {/* ------------------------------------------------------------ right: controls */}
        <div className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
              Pilih mode
            </span>
            <span className="font-mono text-[10px] font-semibold text-ink/40">
              1 link · 3 mode
            </span>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="Mode unduhan">
            {MODE_TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={controlsLocked}
                  onClick={() => selectMode(tab.id)}
                  className={cn(
                    "btn-pop flex flex-col items-center justify-center gap-1.5 rounded-xl border-[3px] border-ink px-2 py-3 text-center transition-colors",
                    selected ? "bg-violet text-white" : "bg-white text-ink hover:bg-violet-soft/60",
                    controlsLocked ? "cursor-not-allowed shadow-none opacity-55" : "shadow-brutal-sm",
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    <Icon className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
                    <span className="font-display text-base font-bold leading-none">{tab.label}</span>
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[9px] font-bold uppercase tracking-[0.08em]",
                      selected ? "text-lime" : "text-ink/45",
                    )}
                  >
                    {tab.hint}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-5" aria-live="off">
            <ModeOptions />
          </div>

          <RemoteTrimEditor />

          {validationError ? (
            <div
              role="alert"
              className="fade-up mt-4 flex items-start gap-2.5 rounded-xl border-2 border-ink bg-orange-soft px-3.5 py-2.5 text-sm font-semibold leading-snug"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} aria-hidden="true" />
              <span>
                {validationError}
                {info.duration != null && mode !== "gif" && trimEnabled === false
                  ? ` Durasi media ${formatDurationLong(info.duration)}.`
                  : ""}
              </span>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => void startMainJob()}
            disabled={ctaDisabled}
            className="btn-pop mt-4 flex w-full items-center justify-center gap-2.5 rounded-xl border-[3px] border-ink bg-violet px-5 py-4 font-display text-base font-bold uppercase tracking-wide text-white shadow-brutal-md transition-colors hover:bg-violet-dark disabled:cursor-not-allowed disabled:shadow-none disabled:opacity-55 disabled:hover:bg-violet sm:text-lg"
          >
            {isJobRunning ? (
              <>
                <LoaderCircle className="h-5 w-5 animate-spin" strokeWidth={2.8} aria-hidden="true" />
                Sedang diproses...
              </>
            ) : busyWithExtraction ? (
              <>
                <LoaderCircle className="h-5 w-5 animate-spin" strokeWidth={2.8} aria-hidden="true" />
                Menunggu ekstraksi selesai...
              </>
            ) : (
              <>
                <ArrowDownToLine className="h-5 w-5" strokeWidth={2.8} aria-hidden="true" />
                {ctaLabel}
              </>
            )}
          </button>

          <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-[11px] font-medium text-ink/50">
            <Lock className="h-3 w-3" strokeWidth={2.6} aria-hidden="true" />
            Diproses aman di server · file dihapus otomatis setelah 30 menit
          </p>

          {job ? <JobPanel job={job} /> : null}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- wrapper */
export function PreviewCard() {
  const { info, infoLoading, infoError } = useDownloader();

  if (infoLoading) return <LoadingCard />;
  if (infoError) return <ErrorCard message={infoError} />;
  if (info) return <MediaPreview info={info} />;
  return <EmptyCard />;
}
