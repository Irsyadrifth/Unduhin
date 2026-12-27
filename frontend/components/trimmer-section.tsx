"use client";

import { useEffect, useRef, useState } from "react";
import {
  FileVideo,
  Film,
  Info,
  LoaderCircle,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  pollJobUntilDone,
  toApiError,
  triggerBrowserDownload,
  uploadFormWithProgress,
} from "@/lib/api";
import { clamp, cn, fileExtension, formatDuration, isJobActive } from "@/lib/format";
import type { HistoryItem, Job, JobCreateResponse } from "@/lib/types";
import { FileDropzone } from "./file-dropzone";
import { JobPanel } from "./job-panel";
import { useHistory, useToast } from "./providers";
import { DualRange, TimeField } from "./range-slider";
import { ProgressBar, SectionHeader, StepLabel } from "./ui";

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const MAX_SOURCE_SECONDS = 15 * 60;
const MAX_CLIP_SECONDS = 15 * 60;
const PLAYABLE_EXT = new Set(["mp4", "mov", "webm", "m4v"]);
const PRESETS = [5, 10, 15, 30];
const ACCEPT_VIDEO = ".mp4,.mov,.webm,.m4v,video/mp4,video/webm,video/quicktime,video/x-m4v";

export function TrimmerSection() {
  const { addHistory } = useHistory();
  const { toast } = useToast();

  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [metadataError, setMetadataError] = useState(false);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [job, setJob] = useState<Job | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const tokenRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      tokenRef.current += 1;
    };
  }, []);

  // Create (and always revoke) an object URL for the selected local file.
  useEffect(() => {
    if (!file) {
      setVideoUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Keep the preview frame in sync with the chosen clip range.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || duration <= 0) return;
    const time = video.currentTime;
    if (video.paused) {
      if (time < start - 0.12 || time > end + 0.05) {
        try {
          video.currentTime = clamp(start, 0, Math.max(0, duration - 0.05));
          setCurrentTime(clamp(start, 0, Math.max(0, duration - 0.05)));
        } catch {
          /* seeking before metadata is ready can throw */
        }
      }
    } else if (time < start - 0.05) {
      try {
        video.currentTime = start;
      } catch {
        /* ignore */
      }
    }
  }, [start, end, duration]);

  const jobActive = Boolean(job && isJobActive(job.status));
  const running = starting || uploadPct !== null || jobActive;
  const clip = Math.max(0, end - start);
  const sourceTooLong = duration > MAX_SOURCE_SECONDS;
  const sliderMax = Math.max(duration, 1);
  const hasPlayableDuration = duration > 0 && !metadataError;

  const validationMessage = (() => {
    if (!file) return null;
    if (metadataError) {
      return "Browser tidak bisa memutar file ini. Coba video MP4 (H.264) atau WebM lain, ya.";
    }
    if (duration <= 0) return null;
    if (sourceTooLong) {
      return `Durasi video ${formatDuration(duration)} melebihi batas ${MAX_SOURCE_SECONDS / 60} menit untuk trimmer lokal. Pilih video yang lebih pendek.`;
    }
    if (duration < 0.5) return "Video terlalu pendek untuk dipotong (minimal 0,5 detik).";
    if (clip < 0.5) return "Potongan klip minimal 0,5 detik.";
    if (clip > MAX_CLIP_SECONDS + 0.001) return "Potongan klip maksimal 15 menit.";
    return null;
  })();

  const clipValid =
    Boolean(file) &&
    hasPlayableDuration &&
    !sourceTooLong &&
    duration >= 0.5 &&
    clip >= 0.5 &&
    clip <= MAX_CLIP_SECONDS + 0.001;

  const clearOldResult = () => {
    if (job && !isJobActive(job.status)) setJob(null);
    if (localError) setLocalError(null);
  };

  const handleReject = (message: string) => {
    setLocalError(message);
    toast({ title: "File tidak bisa dipakai", description: message, variant: "error" });
  };

  const resetPlaybackState = () => {
    setDuration(0);
    setCurrentTime(0);
    setPlaying(false);
    setMuted(false);
    setMetadataError(false);
    setStart(0);
    setEnd(0);
  };

  const handleFile = (next: File) => {
    tokenRef.current += 1;
    setFile(next);
    resetPlaybackState();
    setJob(null);
    setUploadPct(null);
    setStarting(false);
    setLocalError(null);
  };

  const handleDropFile = (next: File) => {
    const ext = fileExtension(next.name);
    if (!PLAYABLE_EXT.has(ext)) {
      toast({
        title: "Format belum didukung trimmer",
        description: "Gunakan MP4, MOV, WebM, atau M4V agar preview bisa diputar di browser.",
        variant: "error",
      });
      return;
    }
    handleFile(next);
  };

  const clearFile = () => {
    tokenRef.current += 1;
    setFile(null);
    resetPlaybackState();
    setJob(null);
    setUploadPct(null);
    setStarting(false);
    setLocalError(null);
  };

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    const value = video.duration;
    if (!Number.isFinite(value) || value <= 0) {
      setMetadataError(true);
      return;
    }
    setMetadataError(false);
    setDuration(value);
    setStart(0);
    setEnd(Math.max(Math.min(0.5, value), Math.min(value, 30)));
    setCurrentTime(0);
  };

  const applyRange = (nextStart: number, nextEnd: number) => {
    if (running || duration <= 0) return;
    clearOldResult();
    const max = duration;
    let safeStart = clamp(Number.isFinite(nextStart) ? nextStart : 0, 0, max);
    let safeEnd = clamp(Number.isFinite(nextEnd) ? nextEnd : max, 0, max);
    if (safeEnd - safeStart < 0.5) {
      if (safeStart + 0.5 <= max) safeEnd = safeStart + 0.5;
      else safeStart = Math.max(0, safeEnd - 0.5);
    }
    if (safeEnd - safeStart > MAX_CLIP_SECONDS) {
      safeEnd = Math.min(max, safeStart + MAX_CLIP_SECONDS);
    }
    setStart(safeStart);
    setEnd(safeEnd);
  };

  const applyPreset = (seconds: number) => {
    if (duration <= 0 || running) return;
    const length = Math.min(seconds, duration, MAX_CLIP_SECONDS);
    if (length < 0.5) return;
    let nextStart = Math.min(start, Math.max(0, duration - length));
    if (nextStart + length > duration + 0.001) nextStart = 0;
    applyRange(nextStart, nextStart + length);
  };

  /* ------------------------------------------------------------ playback */
  const togglePlay = () => {
    const video = videoRef.current;
    if (!video || !hasPlayableDuration) return;
    if (video.paused) {
      const clipStart = clamp(start, 0, Math.max(0, duration - 0.05));
      if (video.currentTime < clipStart - 0.02 || video.currentTime >= end - 0.05) {
        try {
          video.currentTime = clipStart;
        } catch {
          /* ignore */
        }
      }
      void video.play().catch(() => {
        if (mountedRef.current) setPlaying(false);
      });
    } else {
      video.pause();
    }
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    const time = video.currentTime;
    setCurrentTime(time);
    if (!video.paused && end > 0 && time >= end - 0.02) {
      video.pause();
      setPlaying(false);
      const clipStart = clamp(start, 0, Math.max(0, duration - 0.05));
      try {
        video.currentTime = clipStart;
      } catch {
        /* ignore */
      }
      setCurrentTime(clipStart);
    }
  };

  /* ------------------------------------------------------------ submit */
  const handleTrim = async () => {
    if (!file) {
      toast({ title: "Pilih video dulu", description: "Tarik & lepas video atau klik area unggah.", variant: "info" });
      return;
    }
    if (running || !clipValid) return;

    const token = (tokenRef.current += 1);
    const video = videoRef.current;
    if (video && !video.paused) video.pause();

    setLocalError(null);
    setStarting(true);
    setUploadPct(0);
    setJob(null);

    const stem = file.name.replace(/\.[^.]+$/, "") || "video";
    const trimmedStart = Math.max(0, Number(start.toFixed(2)));
    let trimmedEnd = Number(end.toFixed(2));
    if (trimmedEnd - trimmedStart < 0.5) trimmedEnd = trimmedStart + 0.5;
    trimmedEnd = Math.min(trimmedEnd, Math.max(duration, trimmedStart + 0.5));

    try {
      const form = new FormData();
      form.append("file", file, file.name);
      form.append("start", trimmedStart.toFixed(2));
      form.append("end", trimmedEnd.toFixed(2));

      const created = await uploadFormWithProgress<JobCreateResponse>("/api/trim", form, (pct) => {
        if (mountedRef.current && token === tokenRef.current) setUploadPct(pct);
      });
      if (!mountedRef.current || token !== tokenRef.current) return;

      setUploadPct(null);
      setStarting(false);

      const now = new Date().toISOString();
      setJob({
        id: created.job_id,
        kind: "trim",
        status: "queued",
        progress: 0,
        stage: "Masuk antrean...",
        title: stem,
        filename: null,
        format: "MP4",
        size: null,
        duration: Number((trimmedEnd - trimmedStart).toFixed(2)),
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
          kind: "trim",
          title: finished.title || stem,
          format: finished.format || "MP4",
          quality: `Potongan ${formatDuration(trimmedStart)}–${formatDuration(trimmedEnd)}`,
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
          title: "Klip siap — unduhan dimulai!",
          description: finished.filename ?? undefined,
          variant: "success",
        });
        window.setTimeout(() => triggerBrowserDownload(finished.download_url), 220);
      } else {
        toast({
          title: "Pemotongan gagal",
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
      toast({ title: "Pemotongan gagal dimulai", description: apiError.message, variant: "error" });
    }
  };

  const controlsDisabled = running || !hasPlayableDuration;
  const ctaText = jobActive
    ? "Sedang memproses..."
    : uploadPct !== null
      ? `Mengunggah ${uploadPct}%`
      : starting
        ? "Menyiapkan..."
        : "Potong & unduh MP4";

  return (
    <section
      id="trimmer"
      className="relative scroll-mt-20 overflow-hidden border-y-[3px] border-ink bg-violet bg-dots-light py-16 text-white sm:py-20 lg:py-24"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 top-12 hidden h-52 w-52 rotate-12 rounded-[40px] border-[3px] border-ink bg-violet-dark lg:block"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-10 bottom-16 hidden h-24 w-24 -rotate-12 rounded-2xl border-[3px] border-ink bg-orange lg:block"
      />

      <div className="shell relative">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            light
            tag="03 — Trimmer lokal"
            tagClassName="bg-lime text-ink"
            title={
              <>
                Potong bagian penting.{" "}
                <span className="text-lime">Buang sisanya.</span>
              </>
            }
            description="Pilih video, geser dua tuas untuk menentukan bagian yang mau diambil, lalu unduh klip MP4-mu. Preview langsung di browser, pemotongan presisi di server."
          />
          <div className="flex shrink-0 flex-wrap gap-2 lg:pb-2">
            {["Preview langsung", "Re-encode presisi", "Maks. 15 menit"].map((chip) => (
              <span
                key={chip}
                className="rounded-md border-2 border-ink bg-ink px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-lime"
              >
                {chip}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-10 rounded-2xl border-[3px] border-ink bg-paper p-5 text-ink shadow-brutal-xl sm:p-7">
          <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr]">
            {/* ---------------------------------------------- left: file + preview */}
            <div>
              <StepLabel number="1" title="Pilih & cek video" hint="MP4 · MOV · WebM · M4V" />
              <div className="mt-3">
                <FileDropzone
                  file={file}
                  onFile={handleDropFile}
                  onClear={clearFile}
                  accept={ACCEPT_VIDEO}
                  maxBytes={MAX_UPLOAD_BYTES}
                  title="Tarik & lepas video di sini"
                  subtitle="atau klik untuk memilih dari perangkat. Format MP4, MOV, WebM, atau M4V."
                  note="Maks. 100 MB · Video maks. 15 menit"
                  fileIcon={<FileVideo className="h-5 w-5 text-ink" strokeWidth={2.5} aria-hidden="true" />}
                  disabled={running}
                  onReject={handleReject}
                />
              </div>

              <div className="relative mt-4 aspect-video overflow-hidden rounded-xl border-[3px] border-ink bg-ink shadow-brutal">
                {videoUrl && !metadataError ? (
                  <video
                    key={videoUrl}
                    ref={videoRef}
                    src={videoUrl}
                    playsInline
                    preload="metadata"
                    muted={muted}
                    onClick={togglePlay}
                    onLoadedMetadata={handleLoadedMetadata}
                    onTimeUpdate={handleTimeUpdate}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onEnded={() => setPlaying(false)}
                    onError={() => setMetadataError(true)}
                    className="h-full w-full cursor-pointer object-contain"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center">
                    <Film className="h-12 w-12 text-lime" strokeWidth={1.7} aria-hidden="true" />
                    <p className="text-sm font-semibold text-white/85">
                      {metadataError
                        ? "Preview tidak bisa diputar di browser ini."
                        : "Preview video muncul di sini."}
                    </p>
                    <p className="max-w-xs text-xs font-medium leading-relaxed text-white/50">
                      {metadataError
                        ? "Coba video MP4 (H.264) atau WebM lain, ya."
                        : "Pilih video di atas untuk mulai memotong."}
                    </p>
                  </div>
                )}

                {videoUrl && !metadataError ? (
                  <>
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-2 bg-white/25"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full bg-lime transition-[width] duration-150 ease-linear"
                        style={{
                          width: `${duration > 0 ? clamp((currentTime / duration) * 100, 0, 100) : 0}%`,
                        }}
                      />
                    </div>
                    {playing ? (
                      <span className="pointer-events-none absolute left-3 top-3 rounded-md border-2 border-ink bg-lime px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-ink">
                        ● Memutar klip
                      </span>
                    ) : null}
                  </>
                ) : null}
              </div>

              <div className="mt-3 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={togglePlay}
                  disabled={!hasPlayableDuration}
                  aria-label={playing ? "Jeda preview" : "Putar preview klip"}
                  className="btn-pop flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-[3px] border-ink bg-lime text-ink shadow-brutal-sm disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
                >
                  {playing ? (
                    <Pause className="h-5 w-5" fill="currentColor" strokeWidth={0} aria-hidden="true" />
                  ) : (
                    <Play className="h-5 w-5 translate-x-[1px]" fill="currentColor" strokeWidth={0} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setMuted((value) => !value)}
                  disabled={!hasPlayableDuration}
                  aria-label={muted ? "Nyalakan suara preview" : "Bisukan suara preview"}
                  aria-pressed={muted}
                  className="btn-pop flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-white shadow-brutal-sm disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
                >
                  {muted ? (
                    <VolumeX className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                  )}
                </button>
                <div
                  className="min-w-0 flex-1 rounded-xl border-2 border-ink bg-white px-3 py-2.5 font-mono text-xs font-bold tabular-nums shadow-brutal-sm"
                  aria-live="off"
                >
                  <span className="text-violet">{formatDuration(hasPlayableDuration ? currentTime : null, true)}</span>
                  <span className="text-ink/40">
                    {" "}
                    / {formatDuration(hasPlayableDuration ? duration : null, true)}
                  </span>
                </div>
              </div>
            </div>

            {/* ---------------------------------------------- right: trim controls */}
            <div className="flex flex-col">
              <StepLabel number="2" title="Pilih potongan" hint="Presisi 0,1 detik" />

              <div className="mt-3 rounded-2xl border-2 border-ink bg-cream p-4 sm:p-5">
                {!file ? (
                  <p className="mb-3 rounded-lg border-2 border-dashed border-ink/30 px-3 py-2 text-xs font-semibold leading-relaxed text-ink/55">
                    Pilih video di langkah 1 dulu, ya. Setelah itu kamu bisa mengatur potongan di
                    sini.
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
                    Rentang potongan
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-md border-2 border-ink bg-lime px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums">
                    <Timer className="h-3 w-3" strokeWidth={2.8} aria-hidden="true" />
                    Durasi klip {formatDuration(hasPlayableDuration && clip >= 0.5 ? clip : null, true)}
                  </span>
                </div>

                <DualRange
                  className="mt-2"
                  min={0}
                  max={sliderMax}
                  step={0.1}
                  minSpan={0.5}
                  start={start}
                  end={end}
                  disabled={controlsDisabled}
                  onChange={applyRange}
                  startLabel="Waktu mulai potongan"
                  endLabel="Waktu selesai potongan"
                />

                <div className="mt-1.5 flex items-end gap-2">
                  <TimeField
                    label="Mulai"
                    value={start}
                    min={0}
                    max={Math.max(0, end - 0.5)}
                    disabled={controlsDisabled}
                    onCommit={(value) => applyRange(value, end)}
                  />
                  <span className="pb-2.5 font-mono text-xs font-bold text-ink/35" aria-hidden="true">
                    →
                  </span>
                  <TimeField
                    label="Selesai"
                    value={end}
                    min={Math.min(start + 0.5, sliderMax)}
                    max={sliderMax}
                    disabled={controlsDisabled}
                    onCommit={(value) => applyRange(start, value)}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-ink/50">
                    Cepat
                  </span>
                  {PRESETS.map((seconds) => {
                    const disabled =
                      controlsDisabled || (duration > 0 && seconds > duration + 0.001);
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
                    disabled={controlsDisabled}
                    onClick={() => applyRange(0, Math.min(duration, MAX_CLIP_SECONDS))}
                    className="btn-pop ml-auto inline-flex items-center gap-1 rounded-md border-2 border-ink bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wide shadow-brutal-sm transition-colors hover:bg-violet-soft disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
                  >
                    <RotateCcw className="h-3 w-3" strokeWidth={2.8} aria-hidden="true" />
                    Pilih semua
                  </button>
                </div>

                <p className="mt-3 flex items-start gap-1.5 text-[11px] font-medium leading-relaxed text-ink/55">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
                  Maksimal klip 15 menit. Tombol putar hanya memutar bagian klip yang dipilih agar
                  kamu bisa cek hasilnya sebelum memotong.
                </p>
              </div>

              {validationMessage ? (
                <div
                  role="alert"
                  className="fade-up mt-4 flex items-start gap-2.5 rounded-xl border-2 border-ink bg-orange-soft px-3.5 py-2.5 text-sm font-semibold leading-snug"
                >
                  <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} aria-hidden="true" />
                  <span>{validationMessage}</span>
                </div>
              ) : null}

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
                onClick={() => void handleTrim()}
                disabled={!clipValid || running}
                className="btn-pop mt-4 flex w-full items-center justify-center gap-2.5 rounded-xl border-[3px] border-ink bg-violet px-5 py-4 font-display text-base font-bold uppercase tracking-wide text-white shadow-brutal-md transition-colors hover:bg-violet-dark disabled:cursor-not-allowed disabled:shadow-none disabled:opacity-55 disabled:hover:bg-violet sm:text-lg"
              >
                {running ? (
                  <>
                    <LoaderCircle className="h-5 w-5 animate-spin" strokeWidth={2.8} aria-hidden="true" />
                    {ctaText}
                  </>
                ) : (
                  <>
                    <Scissors className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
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
                      Mengunggah video
                    </span>
                    <span className="font-mono text-2xl font-bold leading-none tabular-nums">
                      {uploadPct}%
                    </span>
                  </div>
                  <ProgressBar value={uploadPct} tone="orange" className="mt-3" label="Progres unggahan" />
                  <p className="mt-2 truncate text-xs font-semibold text-ink/60">
                    Mengirim {file?.name} ke server untuk dipotong...
                  </p>
                </div>
              ) : null}

              {job ? <JobPanel job={job} onRetry={() => void handleTrim()} /> : null}

              <p className="mt-5 flex items-start gap-2 text-[11px] font-medium leading-relaxed text-ink/50">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ink/70" strokeWidth={2.4} aria-hidden="true" />
                Video diunggah sementara, dipotong ulang dengan FFmpeg, lalu dihapus otomatis.
                Hasilnya MP4 (H.264 + AAC) yang langsung terunduh.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
