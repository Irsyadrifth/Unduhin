"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  getJob,
  getMediaInfo,
  startDownload,
  startSubtitle,
  startThumbnail,
  toApiError,
  triggerBrowserDownload,
} from "@/lib/api";
import {
  clamp,
  extractUrlFromText,
  formatDurationLong,
  isJobActive,
} from "@/lib/format";
import type {
  AudioBitrate,
  AudioFormat,
  DownloadMode,
  DownloadPayload,
  GifFps,
  GifWidth,
  HistoryItem,
  Job,
  JobCreateResponse,
  JobKind,
  MediaInfo,
  VideoQuality,
} from "@/lib/types";
import { useHistory, useToast } from "./providers";

export interface DownloadOptions {
  videoQuality: VideoQuality;
  audioFormat: AudioFormat;
  audioBitrate: AudioBitrate;
  gifFps: GifFps;
  gifWidth: GifWidth;
}

const DEFAULT_OPTIONS: DownloadOptions = {
  videoQuality: 720,
  audioFormat: "mp3",
  audioBitrate: 192,
  gifFps: 15,
  gifWidth: 480,
};

export type ExtractRequest =
  | { kind: "thumbnail" }
  | { kind: "subtitle"; lang: string; auto: boolean; label: string };

export interface ExtractState {
  kind: "thumbnail" | "subtitle";
  label: string;
  progress: number;
  stage: string;
}

interface DownloaderContextValue {
  url: string;
  changeUrl: (value: string) => void;
  info: MediaInfo | null;
  infoLoading: boolean;
  infoError: string | null;
  mode: DownloadMode;
  selectMode: (mode: DownloadMode) => void;
  options: DownloadOptions;
  updateOption: <K extends keyof DownloadOptions>(key: K, value: DownloadOptions[K]) => void;
  trimEnabled: boolean;
  setTrimEnabled: (enabled: boolean) => void;
  trimStart: number;
  trimEnd: number;
  setTrimStart: (value: number) => void;
  setTrimEnd: (value: number) => void;
  setTrimRange: (start: number, end: number) => void;
  job: Job | null;
  isStarting: boolean;
  isJobRunning: boolean;
  /** True while the main job is being started or processed (locks every control). */
  isLocked: boolean;
  extractState: ExtractState | null;
  validationError: string | null;
  processUrl: (rawOverride?: string) => Promise<void>;
  startMainJob: () => Promise<void>;
  startExtraction: (request: ExtractRequest) => Promise<void>;
  resetMedia: () => void;
}

const DownloaderContext = createContext<DownloaderContextValue | null>(null);

export function useDownloader(): DownloaderContextValue {
  const context = useContext(DownloaderContext);
  if (!context) throw new Error("useDownloader must be used inside DownloaderProvider");
  return context;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function scrollToPreview(): void {
  if (typeof window === "undefined") return;
  window.setTimeout(() => {
    const preview = document.getElementById("preview");
    if (!preview) return;
    const rect = preview.getBoundingClientRect();
    const visible = rect.top >= 0 && rect.top < window.innerHeight * 0.7;
    if (!visible) preview.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 120);
}

function makeJob(
  id: string,
  kind: JobKind,
  status: Job["status"],
  stage: string,
  fields: Partial<Job> = {},
): Job {
  const now = new Date().toISOString();
  return {
    id,
    kind,
    status,
    progress: status === "failed" ? 0 : status === "completed" ? 100 : 0,
    stage,
    title: null,
    filename: null,
    format: null,
    size: null,
    duration: null,
    error: null,
    error_code: null,
    created_at: now,
    updated_at: now,
    expires_at: null,
    download_url: null,
    ...fields,
  };
}

function pickDefaultQuality(info: MediaInfo): VideoQuality {
  const heights = info.available_heights?.length
    ? info.available_heights
    : info.max_height != null && info.max_height < 360
      ? [360]
      : info.max_height == null
        ? [360, 480, 720, 1080]
        : [];
  if (heights.includes(720)) return 720;
  if (heights.length > 0) return Math.max(...heights) as VideoQuality;
  return 720;
}

function gifRequiresTrim(info: MediaInfo): "none" | "auto" | "duration-unknown" {
  const maxGif = info.limits.max_gif_seconds;
  if (info.duration == null) return "duration-unknown";
  if (info.duration > maxGif) return "auto";
  return "none";
}

export function getDownloadValidationError(
  info: MediaInfo | null,
  mode: DownloadMode,
  trimEnabled: boolean,
  trimStart: number,
  trimEnd: number,
): string | null {
  if (!info) return null;
  const { limits } = info;

  if (trimEnabled) {
    if (!Number.isFinite(trimStart) || !Number.isFinite(trimEnd)) {
      return "Atur waktu mulai dan selesai dengan benar.";
    }
    if (trimStart < 0) return "Waktu mulai tidak boleh negatif.";
    if (info.duration != null && trimStart >= info.duration) {
      return "Waktu mulai berada di luar durasi media.";
    }
    if (info.duration != null && trimEnd > info.duration + 0.5) {
      return "Waktu selesai melebihi durasi media.";
    }
    const clip = trimEnd - trimStart;
    if (clip < 0.5) return "Potongan klip minimal 0,5 detik.";
    if (clip > limits.max_clip_seconds) {
      return `Potongan klip maksimal ${Math.round(limits.max_clip_seconds / 60)} menit. Perpendek klipnya, ya.`;
    }
    if (mode === "gif" && clip > limits.max_gif_seconds) {
      return `GIF maksimal ${limits.max_gif_seconds} detik. Perpendek klipnya, ya.`;
    }
    return null;
  }

  if (mode === "gif") {
    if (info.duration == null) {
      return "Durasi media tidak diketahui. Aktifkan potong klip dulu untuk membuat GIF.";
    }
    if (info.duration > limits.max_gif_seconds) {
      return `GIF maksimal ${limits.max_gif_seconds} detik. Aktifkan potong klip untuk memilih bagian pendek.`;
    }
    return null;
  }

  if (info.duration != null && info.duration > limits.max_full_seconds) {
    return `Durasi media ${formatDurationLong(info.duration)} melebihi batas unduhan penuh ${Math.round(
      limits.max_full_seconds / 60,
    )} menit. Aktifkan potong klip untuk mengambil bagian yang lebih pendek.`;
  }
  return null;
}

export function DownloaderProvider({ children }: { children: ReactNode }) {
  const { addHistory } = useHistory();
  const { toast } = useToast();

  const [url, setUrl] = useState("");
  const [info, setInfo] = useState<MediaInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(false);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [mode, setMode] = useState<DownloadMode>("video");
  const [options, setOptions] = useState<DownloadOptions>(DEFAULT_OPTIONS);
  const [trimEnabled, setTrimEnabledState] = useState(false);
  const [trimStart, setTrimStartState] = useState(0);
  const [trimEnd, setTrimEndState] = useState(0);
  const [job, setJob] = useState<Job | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [extractState, setExtractState] = useState<ExtractState | null>(null);

  const modeRef = useRef<DownloadMode>("video");
  const infoTokenRef = useRef(0);
  const mainTokenRef = useRef(0);
  const extractTokenRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      infoTokenRef.current += 1;
      mainTokenRef.current += 1;
      extractTokenRef.current += 1;
    };
  }, []);

  const isJobRunning = Boolean((job && isJobActive(job.status)) || isStarting);
  const isLocked = isJobRunning;

  const validationError = useMemo(
    () => getDownloadValidationError(info, mode, trimEnabled, trimStart, trimEnd),
    [info, mode, trimEnabled, trimStart, trimEnd],
  );

  const clearFinishedJob = useCallback(() => {
    setJob((previous) => (previous && !isJobActive(previous.status) ? null : previous));
  }, []);

  const changeUrl = useCallback((value: string) => {
    setUrl(value);
    setInfoError((previous) => (previous ? null : previous));
  }, []);

  const updateOption = useCallback(
    <K extends keyof DownloadOptions>(key: K, value: DownloadOptions[K]) => {
      if (isLocked) return;
      clearFinishedJob();
      setOptions((previous) => ({ ...previous, [key]: value }));
    },
    [clearFinishedJob, isLocked],
  );

  const setTrimEnabled = useCallback(
    (enabled: boolean) => {
      if (isLocked) return;
      clearFinishedJob();
      if (enabled && info) {
        const duration = info.duration;
        const isGifMode = modeRef.current === "gif";
        const limit = isGifMode
          ? Math.min(info.limits.max_clip_seconds, info.limits.max_gif_seconds)
          : info.limits.max_clip_seconds;
        const maxEnd = duration != null ? duration : Number.POSITIVE_INFINITY;
        let nextStart = Number.isFinite(trimStart) ? Math.max(0, Math.min(trimStart, maxEnd - 0.5)) : 0;
        let nextEnd = trimEnd;

        if (!Number.isFinite(nextEnd) || nextEnd <= nextStart + 0.5) {
          const fallbackLength = Math.min(10, limit);
          nextEnd = duration != null ? Math.min(duration, nextStart + fallbackLength) : fallbackLength;
          if (nextEnd - nextStart < 0.5) nextStart = Math.max(0, nextEnd - 0.5);
        }
        if (nextEnd - nextStart > limit) {
          nextEnd = Math.min(maxEnd, nextStart + limit);
        }
        if (duration != null && nextEnd > duration) nextEnd = duration;
        if (nextEnd - nextStart < 0.5) {
          if (duration != null && duration >= 0.5) {
            nextStart = Math.max(0, Math.min(nextStart, duration - 0.5));
            nextEnd = Math.min(duration, nextStart + 0.5);
          } else {
            nextStart = 0;
            nextEnd = 0.5;
          }
        }
        setTrimStartState(nextStart);
        setTrimEndState(nextEnd);
      }
      setTrimEnabledState(enabled);
    },
    [clearFinishedJob, info, isLocked, trimEnd, trimStart],
  );

  const setTrimStart = useCallback(
    (value: number) => {
      if (isLocked) return;
      clearFinishedJob();
      const maxStart = Math.max(0, trimEnd - 0.5);
      setTrimStartState(Number.isFinite(value) ? clamp(value, 0, maxStart) : 0);
    },
    [clearFinishedJob, isLocked, trimEnd],
  );

  const setTrimEnd = useCallback(
    (value: number) => {
      if (isLocked) return;
      clearFinishedJob();
      const minEnd = trimStart + 0.5;
      const maxEnd = info?.duration != null ? info.duration : 86_400;
      setTrimEndState(Number.isFinite(value) ? clamp(value, Math.min(minEnd, maxEnd), maxEnd) : minEnd);
    },
    [clearFinishedJob, info?.duration, isLocked, trimStart],
  );

  const setTrimRange = useCallback(
    (start: number, end: number) => {
      if (isLocked) return;
      clearFinishedJob();
      const maxEnd = info?.duration != null ? info.duration : 86_400;
      let nextStart = Number.isFinite(start) ? clamp(start, 0, maxEnd) : 0;
      let nextEnd = Number.isFinite(end) ? clamp(end, 0, maxEnd) : maxEnd;
      if (nextEnd - nextStart < 0.5) {
        if (nextStart + 0.5 <= maxEnd) {
          nextEnd = nextStart + 0.5;
        } else {
          nextStart = Math.max(0, nextEnd - 0.5);
        }
      }
      setTrimStartState(nextStart);
      setTrimEndState(nextEnd);
    },
    [clearFinishedJob, info?.duration, isLocked],
  );

  const selectMode = useCallback(
    (nextMode: DownloadMode) => {
      if (isLocked) return;
      modeRef.current = nextMode;
      setMode(nextMode);
      clearFinishedJob();
      if (!info || nextMode !== "gif") return;

      const maxGif = info.limits.max_gif_seconds;
      const requirement = gifRequiresTrim(info);
      if (requirement === "duration-unknown") {
        if (!trimEnabled) {
          const safeEnd = trimEnd > 0.5 ? trimEnd : 10;
          setTrimEnabledState(true);
          setTrimStartState(0);
          setTrimEndState(safeEnd);
        }
        return;
      }
      if (requirement === "auto") {
        if (!trimEnabled) {
          const length = Math.max(0.5, Math.min(info.duration ?? maxGif, maxGif, 12));
          setTrimEnabledState(true);
          setTrimStartState(0);
          setTrimEndState(length);
        } else if (trimEnd - trimStart > maxGif) {
          const duration = info.duration ?? maxGif;
          const nextStart = Math.max(0, Math.min(trimStart, Math.max(0, duration - 0.5)));
          let nextEnd = Math.min(duration, nextStart + maxGif);
          if (nextEnd - nextStart < 0.5) nextEnd = Math.min(duration, nextStart + 0.5);
          setTrimStartState(nextStart);
          setTrimEndState(Math.max(nextEnd, Math.min(duration, nextStart + 0.5)));
        }
      }
    },
    [clearFinishedJob, info, isLocked, trimEnabled, trimEnd, trimStart],
  );

  const cancelWork = useCallback(() => {
    infoTokenRef.current += 1;
    mainTokenRef.current += 1;
    extractTokenRef.current += 1;
    setInfoLoading(false);
    setIsStarting(false);
    setExtractState(null);
  }, []);

  const resetMedia = useCallback(() => {
    cancelWork();
    setInfo(null);
    setInfoError(null);
    setJob(null);
    setTrimEnabledState(false);
    setTrimStartState(0);
    setTrimEndState(0);
  }, [cancelWork]);

  const processUrl = useCallback(
    async (rawOverride?: string) => {
      if (!mountedRef.current) return;
      let raw = (rawOverride ?? url).trim();
      if (!raw) {
        try {
          if (navigator.clipboard?.readText) {
            raw = (await navigator.clipboard.readText()).trim();
          }
        } catch {
          raw = "";
        }
        if (!raw) {
          cancelWork();
          setInfo(null);
          setJob(null);
          setTrimEnabledState(false);
          setInfoError(
            "Kotak link masih kosong dan clipboard tidak bisa dibaca. Tempel link secara manual, ya.",
          );
          scrollToPreview();
          return;
        }
      }

      const extracted = extractUrlFromText(raw);
      if (!extracted) {
        cancelWork();
        setInfo(null);
        setJob(null);
        setTrimEnabledState(false);
        setInfoError(
          "Hmm, itu bukan link yang valid. Tempel URL publik yang diawali http:// atau https://.",
        );
        scrollToPreview();
        return;
      }

      const token = (infoTokenRef.current += 1);
      mainTokenRef.current += 1;
      extractTokenRef.current += 1;
      setUrl(extracted);
      setInfo(null);
      setInfoError(null);
      setInfoLoading(true);
      setJob(null);
      setIsStarting(false);
      setExtractState(null);
      setTrimEnabledState(false);
      scrollToPreview();

      try {
        const data = await getMediaInfo(extracted);
        if (!mountedRef.current || token !== infoTokenRef.current) return;
        setInfo(data);
        setUrl(data.url);
        setOptions((previous) => ({ ...previous, videoQuality: pickDefaultQuality(data) }));

        const preference = modeRef.current;
        const durationsEnd =
          data.duration != null ? Math.min(data.duration, data.limits.max_clip_seconds) : 0;
        if (preference === "gif" && gifRequiresTrim(data) !== "none") {
          const maxGif = data.limits.max_gif_seconds;
          setTrimEnabledState(true);
          setTrimStartState(0);
          setTrimEndState(
            data.duration != null
              ? Math.max(0.5, Math.min(data.duration, maxGif, 12))
              : 10,
          );
        } else {
          setTrimEnabledState(false);
          setTrimStartState(0);
          setTrimEndState(durationsEnd);
        }
      } catch (error) {
        if (!mountedRef.current || token !== infoTokenRef.current) return;
        const apiError = toApiError(error);
        setInfoError(apiError.message);
        setInfo(null);
      } finally {
        if (mountedRef.current && token === infoTokenRef.current) {
          setInfoLoading(false);
        }
      }
    },
    [cancelWork, url],
  );

  const startMainJob = useCallback(async () => {
    if (!info || isLocked || !mountedRef.current) return;
    if (validationError) {
      toast({ title: "Cek lagi pengaturannya", description: validationError, variant: "error" });
      return;
    }

    const token = (mainTokenRef.current += 1);
    const capturedInfo = info;
    const capturedMode = mode;
    const capturedOptions = options;
    const capturedTrimEnabled = trimEnabled;
    const capturedTrimStart = trimStart;
    const capturedTrimEnd = trimEnd;

    const qualityLabel =
      capturedMode === "video"
        ? `${capturedOptions.videoQuality}p`
        : capturedMode === "audio"
          ? capturedOptions.audioFormat === "wav"
            ? "WAV"
            : `${capturedOptions.audioFormat.toUpperCase()} · ${capturedOptions.audioBitrate} kbps`
          : `${capturedOptions.gifFps} fps · ${capturedOptions.gifWidth}px`;

    const payload: DownloadPayload = {
      url: capturedInfo.url,
      mode: capturedMode,
      video_quality: capturedOptions.videoQuality,
      audio_format: capturedOptions.audioFormat,
      audio_bitrate: capturedOptions.audioBitrate,
      gif_fps: capturedOptions.gifFps,
      gif_width: capturedOptions.gifWidth,
      ...(capturedTrimEnabled
        ? {
            trim_start: Number(capturedTrimStart.toFixed(2)),
            trim_end: Number(capturedTrimEnd.toFixed(2)),
          }
        : {}),
    };

    const expectedFormat =
      capturedMode === "video" ? "MP4" : capturedMode === "audio" ? capturedOptions.audioFormat.toUpperCase() : "GIF";

    setIsStarting(true);
    extractTokenRef.current += 1;
    setExtractState(null);
    setJob(
      makeJob("pending", "download", "queued", "Mengirim permintaan ke server...", {
        title: capturedInfo.title,
        format: expectedFormat,
        duration: capturedTrimEnabled
          ? capturedTrimEnd - capturedTrimStart
          : capturedInfo.duration,
      }),
    );

    try {
      const created: JobCreateResponse = await startDownload(payload);
      if (!mountedRef.current || token !== mainTokenRef.current) return;
      setJob(
        makeJob(created.job_id, "download", "queued", "Masuk antrean...", {
          title: capturedInfo.title,
          format: expectedFormat,
          duration: capturedTrimEnabled
            ? capturedTrimEnd - capturedTrimStart
            : capturedInfo.duration,
        }),
      );
      setIsStarting(false);

      let networkFailures = 0;
      for (;;) {
        if (!mountedRef.current || token !== mainTokenRef.current) return;
        let current: Job;
        try {
          current = await getJob(created.job_id);
          networkFailures = 0;
        } catch (error) {
          const apiError = toApiError(error);
          if (apiError.status === 0 && networkFailures < 2) {
            networkFailures += 1;
            await delay(900);
            continue;
          }
          if (!mountedRef.current || token !== mainTokenRef.current) return;
          setJob(
            makeJob(created.job_id, "download", "failed", "Gagal", {
              title: capturedInfo.title,
              format: expectedFormat,
              error: apiError.message,
              error_code: apiError.code,
            }),
          );
          toast({ title: "Gagal memantau proses", description: apiError.message, variant: "error" });
          return;
        }

        if (!mountedRef.current || token !== mainTokenRef.current) return;
        setJob(current);

        if (current.status === "completed") {
          const historyItem: HistoryItem = {
            id: current.id,
            kind: "download",
            title: current.title || capturedInfo.title,
            format: current.format || expectedFormat,
            quality: qualityLabel,
            size: current.size,
            duration: current.duration,
            sourceUrl: capturedInfo.url,
            platform: capturedInfo.platform,
            jobId: current.id,
            downloadUrl: current.download_url,
            createdAt: new Date().toISOString(),
            expiresAt: current.expires_at,
            status: "completed",
          };
          addHistory(historyItem);
          toast({
            variant: "success",
            title: "File siap — unduhan dimulai!",
            description: current.filename ?? undefined,
          });
          window.setTimeout(() => triggerBrowserDownload(current.download_url), 220);
          return;
        }

        if (current.status === "failed" || current.status === "expired") {
          toast({
            variant: "error",
            title: "Proses gagal",
            description: current.error ?? "Terjadi kesalahan saat memproses media.",
          });
          return;
        }

        await delay(650);
      }
    } catch (error) {
      if (!mountedRef.current || token !== mainTokenRef.current) return;
      const apiError = toApiError(error);
      setIsStarting(false);
      setJob(
        makeJob("failed", "download", "failed", "Gagal", {
          title: capturedInfo.title,
          format: expectedFormat,
          error: apiError.message,
          error_code: apiError.code,
        }),
      );
      toast({ title: "Tidak bisa memulai unduhan", description: apiError.message, variant: "error" });
    }
  }, [
    addHistory,
    info,
    isLocked,
    mode,
    options,
    toast,
    trimEnabled,
    trimEnd,
    trimStart,
    validationError,
  ]);

  const startExtraction = useCallback(
    async (request: ExtractRequest) => {
      if (!info || extractState || !mountedRef.current) return;
      const token = (extractTokenRef.current += 1);
      const capturedInfo = info;
      const label =
        request.kind === "thumbnail"
          ? "Thumbnail HD"
          : `Subtitle ${request.label}${request.auto ? " (auto)" : ""}`;

      setExtractState({
        kind: request.kind,
        label,
        progress: 0,
        stage: request.kind === "thumbnail" ? "Menyiapkan thumbnail..." : "Menyiapkan subtitle...",
      });

      try {
        const created: JobCreateResponse =
          request.kind === "thumbnail"
            ? await startThumbnail(capturedInfo.url)
            : await startSubtitle(capturedInfo.url, request.lang, request.auto);
        if (!mountedRef.current || token !== extractTokenRef.current) return;

        let networkFailures = 0;
        for (;;) {
          if (!mountedRef.current || token !== extractTokenRef.current) return;
          let current: Job;
          try {
            current = await getJob(created.job_id);
            networkFailures = 0;
          } catch (error) {
            const apiError = toApiError(error);
            if (apiError.status === 0 && networkFailures < 2) {
              networkFailures += 1;
              await delay(800);
              continue;
            }
            throw apiError;
          }
          if (!mountedRef.current || token !== extractTokenRef.current) return;

          setExtractState({
            kind: request.kind,
            label,
            progress: current.progress,
            stage: current.stage,
          });

          if (current.status === "completed") {
            addHistory({
              id: current.id,
              kind: current.kind,
              title: current.title || label,
              format: current.format || (request.kind === "thumbnail" ? "JPG" : "VTT"),
              quality: request.kind === "thumbnail" ? "Resolusi tertinggi" : label,
              size: current.size,
              duration: null,
              sourceUrl: capturedInfo.url,
              platform: capturedInfo.platform,
              jobId: current.id,
              downloadUrl: current.download_url,
              createdAt: new Date().toISOString(),
              expiresAt: current.expires_at,
              status: "completed",
            });
            toast({
              variant: "success",
              title: `${label} siap!`,
              description: current.filename ?? undefined,
            });
            window.setTimeout(() => triggerBrowserDownload(current.download_url), 220);
            setExtractState(null);
            return;
          }

          if (current.status === "failed" || current.status === "expired") {
            toast({
              variant: "error",
              title: `Gagal mengambil ${label.toLowerCase()}`,
              description: current.error ?? "Coba lagi beberapa saat.",
            });
            setExtractState(null);
            return;
          }

          await delay(650);
        }
      } catch (error) {
        if (!mountedRef.current || token !== extractTokenRef.current) return;
        const apiError = toApiError(error);
        toast({
          variant: "error",
          title: `Gagal mengambil ${label.toLowerCase()}`,
          description: apiError.message,
        });
        setExtractState(null);
      }
    },
    [addHistory, extractState, info, toast],
  );

  const value = useMemo<DownloaderContextValue>(
    () => ({
      url,
      changeUrl,
      info,
      infoLoading,
      infoError,
      mode,
      selectMode,
      options,
      updateOption,
      trimEnabled,
      setTrimEnabled,
      trimStart,
      trimEnd,
      setTrimStart,
      setTrimEnd,
      setTrimRange,
      job,
      isStarting,
      isJobRunning,
      isLocked,
      extractState,
      validationError,
      processUrl,
      startMainJob,
      startExtraction,
      resetMedia,
    }),
    [
      url,
      changeUrl,
      info,
      infoLoading,
      infoError,
      mode,
      selectMode,
      options,
      updateOption,
      trimEnabled,
      setTrimEnabled,
      trimStart,
      trimEnd,
      setTrimStart,
      setTrimEnd,
      setTrimRange,
      job,
      isStarting,
      isJobRunning,
      isLocked,
      extractState,
      validationError,
      processUrl,
      startMainJob,
      startExtraction,
      resetMedia,
    ],
  );

  return <DownloaderContext.Provider value={value}>{children}</DownloaderContext.Provider>;
}
