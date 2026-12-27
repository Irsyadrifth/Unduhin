"use client";

import { AlertTriangle, CheckCircle2, Download, LoaderCircle, RotateCcw } from "lucide-react";
import { triggerBrowserDownload } from "@/lib/api";
import { formatBytes, formatDateTimeID, formatDuration, isJobActive } from "@/lib/format";
import type { Job } from "@/lib/types";
import { ProgressBar } from "./ui";

interface JobPanelProps {
  job: Job;
  /** Optional label override for the primary download button. */
  downloadLabel?: string;
  onRetry?: () => void;
}

/**
 * Shared result panel for background jobs: active progress, completed file
 * card with "download again" and friendly failure state.
 */
export function JobPanel({ job, downloadLabel = "Unduh lagi", onRetry }: JobPanelProps) {
  if (isJobActive(job.status)) {
    const progress = Math.round(job.progress);
    return (
      <div
        className="fade-up mt-4 rounded-xl border-[3px] border-ink bg-white p-4 shadow-brutal-sm"
        aria-live="polite"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-ink/70">
            <LoaderCircle className="h-4 w-4 animate-spin text-violet" strokeWidth={2.8} aria-hidden="true" />
            {job.status === "queued" ? "Dalam antrean" : "Sedang diproses"}
          </span>
          <span className="font-mono text-2xl font-bold leading-none tabular-nums">{progress}%</span>
        </div>
        <ProgressBar value={progress} tone="violet" className="mt-3" label="Progres pemrosesan" />
        <p className="mt-2 truncate text-xs font-semibold text-ink/65" title={job.stage}>
          {job.stage || "Memproses..."}
        </p>
      </div>
    );
  }

  if (job.status === "completed") {
    const details = [
      job.format,
      job.size != null ? formatBytes(job.size) : null,
      job.duration != null ? formatDuration(job.duration) : null,
    ].filter(Boolean) as string[];

    return (
      <div className="fade-up mt-4 rounded-xl border-[3px] border-ink bg-lime/45 p-4 shadow-brutal-sm" aria-live="polite">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-lime">
            <CheckCircle2 className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold sm:text-base">File siap diunduh!</p>
            <p className="mt-0.5 break-all font-mono text-[11px] font-semibold leading-relaxed text-ink/70">
              {job.filename ?? "File hasil"}
            </p>
          </div>
        </div>

        {details.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {details.map((detail) => (
              <span
                key={detail}
                className="rounded-md border-2 border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em]"
              >
                {detail}
              </span>
            ))}
          </div>
        ) : null}

        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          {job.download_url ? (
            <button
              type="button"
              onClick={() => triggerBrowserDownload(job.download_url)}
              className="btn-pop inline-flex items-center justify-center gap-2 rounded-lg border-2 border-ink bg-ink px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wide text-lime shadow-brutal-sm"
            >
              <Download className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
              {downloadLabel}
            </button>
          ) : null}
          {job.expires_at ? (
            <p className="text-[11px] font-medium text-ink/60">
              Tersedia di server s.d. {formatDateTimeID(job.expires_at)}
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div role="alert" className="fade-up mt-4 rounded-xl border-[3px] border-ink bg-orange-soft p-4 shadow-brutal-sm">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-orange">
          <AlertTriangle className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold sm:text-base">
            {job.status === "expired" ? "File sudah dibersihkan" : "Proses belum berhasil"}
          </p>
          <p className="mt-1 text-sm font-medium leading-relaxed text-ink/80">
            {job.error ??
              (job.status === "expired"
                ? "File sudah dihapus otomatis dari server. Silakan proses ulang."
                : "Terjadi kesalahan saat memproses. Coba lagi, ya.")}
          </p>
          {job.error_code ? (
            <p className="mt-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-ink/45">
              Kode: {job.error_code}
            </p>
          ) : null}
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="btn-pop mt-3 inline-flex items-center gap-2 rounded-lg border-2 border-ink bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-wide shadow-brutal-sm"
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden="true" />
          Coba lagi
        </button>
      ) : null}
    </div>
  );
}
