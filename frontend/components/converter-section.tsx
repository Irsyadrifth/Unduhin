"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  FileAudio,
  FileImage,
  FileVideo,
  Film,
  Image,
  Info,
  LoaderCircle,
  Music2,
  ShieldCheck,
  Video,
  Wand2,
} from "lucide-react";
import {
  pollJobUntilDone,
  toApiError,
  triggerBrowserDownload,
  uploadFormWithProgress,
} from "@/lib/api";
import {
  cn,
  fileExtension,
  formatBytes,
  isJobActive,
} from "@/lib/format";
import type {
  ConvertTarget,
  GifFps,
  GifWidth,
  HistoryItem,
  Job,
  JobCreateResponse,
  LocalAudioBitrate,
} from "@/lib/types";
import { FileDropzone } from "./file-dropzone";
import { JobPanel } from "./job-panel";
import { useHistory, useToast } from "./providers";
import { PillButton, ProgressBar, SectionHeader, StepLabel } from "./ui";

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

const VIDEO_EXT = new Set(["mp4", "mov", "mkv", "webm", "avi", "m4v", "mpeg", "mpg", "3gp", "ts", "flv"]);
const AUDIO_EXT = new Set(["mp3", "wav", "m4a", "aac", "flac", "ogg", "opus", "wma"]);
const IMAGE_EXT = new Set(["webp", "jpg", "jpeg", "png", "bmp", "tif", "tiff"]);

type FileKind = "video" | "audio" | "image" | "unknown";

function kindOf(file: File | null): FileKind {
  const ext = file ? fileExtension(file.name) : "";
  if (VIDEO_EXT.has(ext)) return "video";
  if (AUDIO_EXT.has(ext)) return "audio";
  if (IMAGE_EXT.has(ext)) return "image";
  return "unknown";
}

const TARGET_ACCEPTS: Record<ConvertTarget, FileKind[]> = {
  mp3: ["video", "audio"],
  mp4: ["video"],
  gif: ["video"],
  png: ["image"],
};

const ACCEPT_ALL =
  ".mp4,.mov,.mkv,.webm,.avi,.m4v,.mpeg,.mpg,.3gp,.ts,.flv,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,.wma,.webp,.jpg,.jpeg,.png,.bmp,.tif,.tiff,video/*,audio/*,image/*";

const TARGETS: Array<{
  value: ConvertTarget;
  title: string;
  desc: string;
  icon: typeof Music2;
}> = [
  { value: "mp3", title: "Audio MP3", desc: "Suara saja, hemat ruang", icon: Music2 },
  { value: "mp4", title: "Video MP4", desc: "H.264 + AAC, kompatibel", icon: Video },
  { value: "gif", title: "GIF Animasi", desc: "Maks. 30 detik", icon: Film },
  { value: "png", title: "Gambar PNG", desc: "Dari WebP, JPG, dll.", icon: Image },
];

const BITRATES: LocalAudioBitrate[] = [128, 192, 320];
const FPS_OPTIONS: Array<{ value: GifFps; label: string }> = [
  { value: 10, label: "10 fps" },
  { value: 15, label: "15 fps" },
  { value: 20, label: "20 fps" },
];
const WIDTH_OPTIONS: GifWidth[] = [320, 480, 640];

function suggestTarget(file: File, current: ConvertTarget): ConvertTarget {
  const kind = kindOf(file);
  if (kind === "image") return "png";
  if (kind === "audio") return "mp3";
  if (kind === "video") return TARGET_ACCEPTS[current].includes("video") ? current : "mp3";
  return current;
}

function qualityLabel(target: ConvertTarget, bitrate: LocalAudioBitrate, fps: GifFps, width: GifWidth): string {
  if (target === "mp3") return `${bitrate} kbps`;
  if (target === "gif") return `${fps} fps · ${width}px`;
  if (target === "mp4") return "H.264 · maks. 1080p";
  return "PNG · lossless";
}

function FileKindIcon({ kind }: { kind: FileKind }) {
  const Icon = kind === "audio" ? FileAudio : kind === "image" ? FileImage : FileVideo;
  return <Icon className="h-5 w-5 text-ink" strokeWidth={2.5} aria-hidden="true" />;
}

export function ConverterSection() {
  const { addHistory } = useHistory();
  const { toast } = useToast();

  const [file, setFile] = useState<File | null>(null);
  const [target, setTarget] = useState<ConvertTarget>("mp3");
  const [bitrate, setBitrate] = useState<LocalAudioBitrate>(192);
  const [gifFps, setGifFps] = useState<GifFps>(15);
  const [gifWidth, setGifWidth] = useState<GifWidth>(480);
  const [job, setJob] = useState<Job | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const tokenRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      tokenRef.current += 1;
    };
  }, []);

  const jobActive = Boolean(job && isJobActive(job.status));
  const running = starting || uploadPct !== null || jobActive;
  const fileKind = kindOf(file);

  const clearOldResult = () => {
    if (job && !isJobActive(job.status)) {
      setJob(null);
      setLocalError(null);
    }
  };

  const reject = (message: string) => {
    setLocalError(message);
    toast({ title: "File tidak bisa dipakai", description: message, variant: "error" });
  };

  const handleFile = (next: File) => {
    tokenRef.current += 1;
    setFile(next);
    setTarget((current) => suggestTarget(next, current));
    setJob(null);
    setUploadPct(null);
    setStarting(false);
    setLocalError(null);
  };

  const clearFile = () => {
    tokenRef.current += 1;
    setFile(null);
    setJob(null);
    setUploadPct(null);
    setStarting(false);
    setLocalError(null);
  };

  const chooseTarget = (value: ConvertTarget) => {
    if (running || value === target) return;
    tokenRef.current += 1;
    setTarget(value);
    setJob(null);
    setUploadPct(null);
    setStarting(false);
    setLocalError(null);
  };

  const changeBitrate = (value: LocalAudioBitrate) => {
    if (running) return;
    clearOldResult();
    setBitrate(value);
  };

  const changeFps = (value: GifFps) => {
    if (running) return;
    clearOldResult();
    setGifFps(value);
  };

  const changeWidth = (value: GifWidth) => {
    if (running) return;
    clearOldResult();
    setGifWidth(value);
  };

  const handleConvert = async () => {
    if (!file) {
      reject("Pilih file yang mau dikonversi dulu, ya.");
      return;
    }
    if (running) return;

    const kind = kindOf(file);
    if (kind !== "unknown" && !TARGET_ACCEPTS[target].includes(kind)) {
      const message = `File .${fileExtension(file.name) || "?"} tidak bisa dikonversi ke ${target.toUpperCase()}. Pilih format tujuan lain.`;
      setLocalError(message);
      toast({ title: "Format tidak cocok", description: message, variant: "error" });
      return;
    }

    const token = (tokenRef.current += 1);
    setLocalError(null);
    setStarting(true);
    setUploadPct(0);
    setJob(null);

    const stem = file.name.replace(/\.[^.]+$/, "") || "file";

    try {
      const form = new FormData();
      form.append("file", file, file.name);
      form.append("target", target);
      form.append("audio_bitrate", String(bitrate));
      form.append("gif_fps", String(gifFps));
      form.append("gif_width", String(gifWidth));

      const created = await uploadFormWithProgress<JobCreateResponse>("/api/convert", form, (pct) => {
        if (mountedRef.current && token === tokenRef.current) setUploadPct(pct);
      });
      if (!mountedRef.current || token !== tokenRef.current) return;

      setUploadPct(null);
      setStarting(false);

      const now = new Date().toISOString();
      setJob({
        id: created.job_id,
        kind: "convert",
        status: "queued",
        progress: 0,
        stage: "Masuk antrean...",
        title: stem,
        filename: null,
        format: target.toUpperCase(),
        size: null,
        duration: null,
        error: null,
        error_code: null,
        created_at: now,
        updated_at: now,
        expires_at: null,
        download_url: null,
      });

      const finished = await pollJobUntilDone(
        created.job_id,
        (update) => {
          if (mountedRef.current && token === tokenRef.current) setJob(update);
        },
        () => !mountedRef.current || token !== tokenRef.current,
      );
      if (!finished || !mountedRef.current || token !== tokenRef.current) return;

      if (finished.status === "completed") {
        const historyItem: HistoryItem = {
          id: finished.id,
          kind: "convert",
          title: finished.title || stem,
          format: finished.format || target.toUpperCase(),
          quality: qualityLabel(target, bitrate, gifFps, gifWidth),
          size: finished.size,
          duration: finished.duration,
          sourceUrl: null,
          platform: null,
          jobId: finished.id,
          downloadUrl: finished.download_url,
          createdAt: new Date().toISOString(),
          expiresAt: finished.expires_at,
          status: "completed",
        };
        addHistory(historyItem);
        toast({
          title: "Konversi selesai!",
          description: finished.filename ?? undefined,
          variant: "success",
        });
        window.setTimeout(() => triggerBrowserDownload(finished.download_url), 220);
      } else {
        toast({
          title: "Konversi gagal",
          description: finished.error ?? "Coba lagi beberapa saat.",
          variant: "error",
        });
      }
    } catch (error) {
      if (!mountedRef.current || token !== tokenRef.current) return;
      const apiError = toApiError(error);
      setUploadPct(null);
      setStarting(false);
      setLocalError(apiError.message);
      toast({ title: "Konversi gagal dimulai", description: apiError.message, variant: "error" });
    }
  };

  const ctaText =
    jobActive
      ? "Sedang memproses..."
      : uploadPct !== null
        ? `Mengunggah ${uploadPct}%`
        : starting
          ? "Menyiapkan..."
          : `Konversi ke ${target.toUpperCase()}`;

  return (
    <section
      id="converter"
      className="relative scroll-mt-20 overflow-hidden border-b-[3px] border-ink bg-cream bg-grid py-16 sm:py-20 lg:py-24"
    >
      <div className="shell">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            tag="02 — Konverter lokal"
            tagClassName="bg-orange text-ink"
            title={
              <>
                Konversi file lokal,{" "}
                <span className="text-violet">tanpa aplikasi tambahan.</span>
              </>
            }
            description="Ubah video jadi MP3, MOV jadi MP4, potongan video jadi GIF, atau WebP jadi PNG. File diproses FFmpeg di server lalu otomatis dihapus."
          />
          <div className="flex shrink-0 flex-wrap gap-2 lg:pb-2">
            {["FFmpeg engine", "Maks. 100 MB", "Upload aman"].map((chip) => (
              <span
                key={chip}
                className="rounded-md border-2 border-ink bg-white px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] shadow-brutal-sm"
              >
                {chip}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-10 rounded-2xl border-[3px] border-ink bg-paper p-5 shadow-brutal-lg sm:p-7">
          <div className="grid gap-8 lg:grid-cols-[1.02fr_0.98fr]">
            {/* ------------------------------------------------ left: file + target */}
            <div>
              <StepLabel number="1" title="Pilih file" hint="Tarik & lepas atau klik" />
              <div className="mt-3">
                <FileDropzone
                  file={file}
                  onFile={handleFile}
                  onClear={clearFile}
                  accept={ACCEPT_ALL}
                  maxBytes={MAX_UPLOAD_BYTES}
                  title="Tarik & lepas file di sini"
                  subtitle="atau klik untuk memilih dari perangkat. Video, audio, atau gambar."
                  note="Maks. 100 MB · Video maks. 15 menit"
                  fileIcon={<FileKindIcon kind={fileKind} />}
                  disabled={running}
                  onReject={reject}
                />
              </div>

              <div className="mt-7">
                <StepLabel number="2" title="Pilih format tujuan" hint="Satu file, satu format" />
                <div
                  className="mt-3 grid grid-cols-2 gap-2.5 xl:grid-cols-4"
                  role="group"
                  aria-label="Format tujuan konversi"
                >
                  {TARGETS.map((item) => {
                    const Icon = item.icon;
                    const selected = target === item.value;
                    const compatible =
                      !file || fileKind === "unknown" || TARGET_ACCEPTS[item.value].includes(fileKind);
                    const locked = running || !compatible;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={selected}
                        disabled={locked}
                        title={
                          !compatible
                            ? fileKind === "audio"
                              ? "Butuh file video untuk konversi ini"
                              : "Tidak cocok untuk jenis file ini"
                            : undefined
                        }
                        onClick={() => chooseTarget(item.value)}
                        className={cn(
                          "btn-pop relative rounded-xl border-[3px] border-ink p-3 text-left transition-colors",
                          selected ? "bg-violet text-white" : "bg-white text-ink hover:bg-violet-soft/60",
                          locked ? "cursor-not-allowed opacity-45 shadow-none" : "shadow-brutal-sm",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={cn(
                              "flex h-9 w-9 items-center justify-center rounded-lg border-2 border-ink",
                              selected ? "bg-white text-violet" : "bg-lime text-ink",
                            )}
                          >
                            <Icon className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
                          </span>
                          {selected ? (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-ink bg-lime text-ink">
                              <Check className="h-3 w-3" strokeWidth={3.5} aria-hidden="true" />
                            </span>
                          ) : null}
                        </div>
                        <span className="mt-3 block font-display text-base font-bold leading-none">
                          → {item.value.toUpperCase()}
                        </span>
                        <span
                          className={cn(
                            "mt-1.5 block text-xs font-bold leading-snug",
                            selected ? "text-white" : "text-ink/75",
                          )}
                        >
                          {item.title}
                        </span>
                        <span
                          className={cn(
                            "mt-0.5 block text-[11px] font-medium leading-snug",
                            selected ? "text-lime" : "text-ink/50",
                          )}
                        >
                          {item.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {file && fileKind === "audio" ? (
                  <p className="mt-2.5 flex items-start gap-1.5 text-[11px] font-medium leading-relaxed text-ink/55">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
                    File audio hanya bisa dikonversi ke MP3. Untuk MP4 atau GIF, pilih file video.
                  </p>
                ) : null}
              </div>
            </div>

            {/* ------------------------------------------------ right: options + go */}
            <div className="flex flex-col rounded-2xl border-2 border-ink bg-cream p-4 sm:p-5">
              <StepLabel number="3" title="Atur & konversi" hint="Selesai otomatis" />

              <div className="mt-4 flex-1">
                {target === "mp3" ? (
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
                        Bitrate MP3
                      </span>
                      <span className="font-mono text-[10px] font-semibold text-ink/45">
                        {bitrate} kbps
                      </span>
                    </div>
                    <div
                      className="mt-2 grid grid-cols-3 gap-2"
                      role="group"
                      aria-label="Pilih bitrate MP3"
                    >
                      {BITRATES.map((value) => (
                        <PillButton
                          key={value}
                          selected={bitrate === value}
                          disabled={running}
                          onClick={() => changeBitrate(value)}
                          className="py-2.5"
                        >
                          {value} kbps
                        </PillButton>
                      ))}
                    </div>
                    <p className="mt-2 text-xs font-medium leading-relaxed text-ink/55">
                      128 kbps pas untuk podcast; 320 kbps untuk kualitas terbaik. Output MP3 44,1
                      kHz stereo.
                    </p>
                  </div>
                ) : null}

                {target === "gif" ? (
                  <div className="space-y-3.5">
                    <div>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
                        Frame rate
                      </span>
                      <div
                        className="mt-2 grid grid-cols-3 gap-2"
                        role="group"
                        aria-label="Pilih frame rate GIF"
                      >
                        {FPS_OPTIONS.map((option) => (
                          <PillButton
                            key={option.value}
                            tone="orange"
                            selected={gifFps === option.value}
                            disabled={running}
                            onClick={() => changeFps(option.value)}
                            className="py-2.5"
                          >
                            {option.label}
                          </PillButton>
                        ))}
                      </div>
                    </div>
                    <div>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
                        Lebar GIF
                      </span>
                      <div
                        className="mt-2 grid grid-cols-3 gap-2"
                        role="group"
                        aria-label="Pilih lebar GIF"
                      >
                        {WIDTH_OPTIONS.map((value) => (
                          <PillButton
                            key={value}
                            tone="orange"
                            selected={gifWidth === value}
                            disabled={running}
                            onClick={() => changeWidth(value)}
                            className="py-2.5"
                          >
                            {value} px
                          </PillButton>
                        ))}
                      </div>
                    </div>
                    <p className="text-xs font-medium leading-relaxed text-ink/55">
                      GIF maksimal 30 detik. Video lebih panjang ditolak — potong dulu di Trimmer
                      atau pilih video pendek.
                    </p>
                  </div>
                ) : null}

                {target === "mp4" ? (
                  <div className="rounded-xl border-2 border-ink bg-white p-3.5 shadow-brutal-sm">
                    <p className="text-sm font-bold">Video → MP4 (H.264 + AAC)</p>
                    <p className="mt-1 text-xs font-medium leading-relaxed text-ink/60">
                      Kompatibel dengan hampir semua perangkat dan media sosial. Resolusi mengikuti
                      sumber, maksimal 1080p, dengan fast-start untuk streaming.
                    </p>
                  </div>
                ) : null}

                {target === "png" ? (
                  <div className="rounded-xl border-2 border-ink bg-white p-3.5 shadow-brutal-sm">
                    <p className="text-sm font-bold">Gambar → PNG (lossless)</p>
                    <p className="mt-1 text-xs font-medium leading-relaxed text-ink/60">
                      Cocok untuk WebP, JPG, BMP, TIFF, dan PNG. Transparansi tetap terjaga dan
                      kualitas tidak diturunkan.
                    </p>
                  </div>
                ) : null}
              </div>

              {localError ? (
                <div
                  role="alert"
                  className="fade-up mt-4 flex items-start gap-2.5 rounded-xl border-2 border-ink bg-orange-soft px-3.5 py-2.5 text-sm font-semibold leading-snug"
                >
                  <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} aria-hidden="true" />
                  <span>{localError}</span>
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => void handleConvert()}
                disabled={!file || running}
                className="btn-pop mt-5 flex w-full items-center justify-center gap-2.5 rounded-xl border-[3px] border-ink bg-violet px-5 py-4 font-display text-base font-bold uppercase tracking-wide text-white shadow-brutal-md transition-colors hover:bg-violet-dark disabled:cursor-not-allowed disabled:shadow-none disabled:opacity-55 disabled:hover:bg-violet sm:text-lg"
              >
                {running ? (
                  <>
                    <LoaderCircle className="h-5 w-5 animate-spin" strokeWidth={2.8} aria-hidden="true" />
                    {ctaText}
                  </>
                ) : (
                  <>
                    <Wand2 className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
                    {ctaText}
                  </>
                )}
              </button>

              {uploadPct !== null && !job ? (
                <div
                  className="fade-up mt-4 rounded-xl border-[3px] border-ink bg-white p-4 shadow-brutal-sm"
                  aria-live="polite"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-ink/70">
                      <LoaderCircle className="h-4 w-4 animate-spin text-orange" strokeWidth={2.8} aria-hidden="true" />
                      Mengunggah file
                    </span>
                    <span className="font-mono text-2xl font-bold leading-none tabular-nums">
                      {uploadPct}%
                    </span>
                  </div>
                  <ProgressBar value={uploadPct} tone="orange" className="mt-3" label="Progres unggahan" />
                  <p className="mt-2 truncate text-xs font-semibold text-ink/60">
                    Mengirim {file?.name} ke server untuk diproses...
                  </p>
                </div>
              ) : null}

              {job ? <JobPanel job={job} onRetry={() => void handleConvert()} /> : null}

              <p className="mt-5 flex items-start gap-2 text-[11px] font-medium leading-relaxed text-ink/50">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ink/70" strokeWidth={2.4} aria-hidden="true" />
                File hanya singgah sementara di server untuk diproses, lalu dihapus otomatis.
                Konversi berjalan di latar belakang — kamu boleh tetap di halaman ini.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
