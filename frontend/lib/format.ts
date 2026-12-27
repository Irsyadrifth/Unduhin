import type { HistoryKind, HistoryItem, JobKind } from "./types";

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function formatDuration(totalSeconds: number | null | undefined, tenths = false): string {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return "--:--";
  }
  const safe = Math.max(0, totalSeconds);
  if (tenths) {
    const minutes = Math.floor(safe / 60);
    const seconds = safe - minutes * 60;
    const secondsText = seconds.toFixed(1).padStart(4, "0");
    if (minutes >= 60) {
      const hours = Math.floor(minutes / 60);
      const remMinutes = minutes % 60;
      return `${hours}:${String(remMinutes).padStart(2, "0")}:${secondsText}`;
    }
    return `${String(minutes).padStart(2, "0")}:${secondsText}`;
  }
  const rounded = Math.round(safe);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatDurationLong(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(totalSeconds)) return "tidak diketahui";
  const seconds = Math.round(totalSeconds);
  if (seconds < 60) return `${seconds} detik`;
  const minutes = Math.floor(seconds / 60);
  const rem = seconds % 60;
  if (minutes < 60) return rem ? `${minutes} menit ${rem} detik` : `${minutes} menit`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes ? `${hours} jam ${remMinutes} menit` : `${hours} jam`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "--";
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** index;
  const digits = index === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toLocaleString("id-ID", { maximumFractionDigits: digits, minimumFractionDigits: 0 })} ${units[index]}`;
}

export function formatCompactNumber(value: number | null | undefined): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

export function formatDateID(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

export function formatDateTimeID(value: string | null | undefined): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function relativeTimeID(value: string | null | undefined, now = Date.now()): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  const diffSeconds = Math.round((date.getTime() - now) / 1000);
  const abs = Math.abs(diffSeconds);
  if (abs < 45) return "Baru saja";
  const formatter = new Intl.RelativeTimeFormat("id-ID", { numeric: "auto" });
  if (abs < 3600) return formatter.format(Math.round(diffSeconds / 60), "minute");
  if (abs < 86400) return formatter.format(Math.round(diffSeconds / 3600), "hour");
  if (abs < 86400 * 30) return formatter.format(Math.round(diffSeconds / 86400), "day");
  return formatDateTimeID(value);
}

export function toClockLabel(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/** Extract the first http(s) URL from pasted text, or add https:// to a bare domain. */
export function extractUrlFromText(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const explicit = text.match(/https?:\/\/[^\s<>"']+/i);
  let candidate = explicit ? explicit[0] : null;
  if (!candidate) {
    // Bare domain like "youtube.com/watch?v=..." (must look like a domain).
    const firstToken = text.split(/\s+/)[0] ?? "";
    if (/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#].*)?$/i.test(firstToken)) {
      candidate = `https://${firstToken}`;
    }
  }
  if (!candidate) return null;
  candidate = candidate.replace(/[),.;!?\]}]+$/g, "");
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      // Allow localhost-ish only for validation feedback by backend; reject single labels here.
      if (parsed.hostname !== "localhost") return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isJobActive(status: string | null | undefined): boolean {
  return status === "queued" || status === "processing";
}

export function kindLabel(kind: JobKind | HistoryKind): string {
  switch (kind) {
    case "download":
      return "Unduhan";
    case "convert":
      return "Konversi";
    case "trim":
      return "Potong klip";
    case "thumbnail":
      return "Thumbnail";
    case "subtitle":
      return "Subtitle";
    default:
      return "Lainnya";
  }
}

export function historyKindGroup(kind: HistoryKind): "download" | "convert" | "trim" {
  if (kind === "convert") return "convert";
  if (kind === "trim") return "trim";
  return "download";
}

export function isHistoryExpired(item: Pick<HistoryItem, "expiresAt" | "downloadUrl">, now = Date.now()): boolean {
  if (!item.downloadUrl) return true;
  if (!item.expiresAt) return false;
  const time = new Date(item.expiresAt).getTime();
  return Number.isFinite(time) && time <= now;
}

export function fileExtension(filename: string): string {
  const index = filename.lastIndexOf(".");
  return index >= 0 ? filename.slice(index + 1).toLowerCase() : "";
}

export function truncateMiddle(value: string, maxLength = 42): string {
  if (value.length <= maxLength) return value;
  const head = Math.ceil((maxLength - 1) / 2);
  const tail = Math.floor((maxLength - 1) / 2);
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}
