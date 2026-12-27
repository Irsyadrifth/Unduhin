"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  Eraser,
  FileText,
  Film,
  HardDrive,
  History as HistoryIcon,
  Image as ImageIcon,
  Info,
  Library,
  LoaderCircle,
  Music2,
  Scissors,
  Search,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { getJob, toApiError, triggerBrowserDownload } from "@/lib/api";
import {
  cn,
  formatBytes,
  formatDateTimeID,
  isHistoryExpired,
  kindLabel,
  relativeTimeID,
} from "@/lib/format";
import type { HistoryItem, HistoryKind } from "@/lib/types";
import { useHistory, useToast } from "./providers";
import { PillButton, SectionHeader, focusUrlInput } from "./ui";

type FilterId = "all" | "download" | "convert" | "trim";

const FILTERS: Array<{ id: FilterId; label: string }> = [
  { id: "all", label: "Semua" },
  { id: "download", label: "Unduhan" },
  { id: "convert", label: "Konversi" },
  { id: "trim", label: "Potong klip" },
];

function matchesFilter(kind: HistoryKind, filter: FilterId): boolean {
  if (filter === "all") return true;
  if (filter === "convert") return kind === "convert";
  if (filter === "trim") return kind === "trim";
  return kind === "download" || kind === "thumbnail" || kind === "subtitle";
}

function itemIcon(item: HistoryItem) {
  const format = item.format.toUpperCase();
  if (format === "MP3" || format === "WAV" || format === "M4A") return Music2;
  if (format === "GIF") return Film;
  if (format === "JPG" || format === "PNG" || item.kind === "thumbnail") return ImageIcon;
  if (item.kind === "subtitle") return FileText;
  if (item.kind === "trim") return Scissors;
  return Video;
}

function tileClass(kind: HistoryKind): string {
  switch (kind) {
    case "convert":
      return "bg-orange-soft";
    case "trim":
      return "bg-violet-soft";
    case "subtitle":
      return "bg-white";
    case "thumbnail":
      return "bg-pink";
    default:
      return "bg-lime";
  }
}

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function StatCard({
  icon,
  label,
  value,
  hint,
  iconClass,
}: {
  icon: typeof Library;
  label: string;
  value: string;
  hint: string;
  iconClass: string;
}) {
  const Icon = icon;
  return (
    <div className="flex items-center gap-3.5 rounded-xl border-[3px] border-ink bg-white p-4 shadow-brutal-sm">
      <span
        className={cn(
          "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-ink shadow-brutal-sm",
          iconClass,
        )}
      >
        <Icon className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-ink/50">{label}</p>
        <p className="mt-0.5 truncate font-display text-2xl font-bold leading-none tabular-nums">{value}</p>
        <p className="mt-0.5 truncate text-[11px] font-medium text-ink/50">{hint}</p>
      </div>
    </div>
  );
}

export function HistorySection() {
  const { items, loaded, removeHistory, clearHistory } = useHistory();
  const { toast } = useToast();

  const [filter, setFilter] = useState<FilterId>("all");
  const [query, setQuery] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!confirmOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirmOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [confirmOpen]);

  const counts = useMemo(() => {
    const result: Record<FilterId, number> = { all: items.length, download: 0, convert: 0, trim: 0 };
    for (const item of items) {
      if (item.kind === "convert") result.convert += 1;
      else if (item.kind === "trim") result.trim += 1;
      else result.download += 1;
    }
    return result;
  }, [items]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => {
      if (!matchesFilter(item.kind, filter)) return false;
      if (!needle) return true;
      const haystack = [item.title, item.format, item.quality, item.platform, hostOf(item.sourceUrl)]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [filter, items, query]);

  const totalSize = useMemo(() => items.reduce((sum, item) => sum + (item.size ?? 0), 0), [items]);
  const availableCount = useMemo(
    () => items.filter((item) => !isHistoryExpired(item, now)).length,
    [items, now],
  );

  const handleRedownload = async (item: HistoryItem) => {
    if (checkingId) return;
    if (!item.downloadUrl || isHistoryExpired(item, now)) {
      toast({
        title: "File sudah dibersihkan",
        description: "Masa simpan 30 menit sudah lewat. Proses ulang dari link aslinya untuk mengunduh lagi.",
        variant: "error",
      });
      return;
    }
    setCheckingId(item.id);
    try {
      const job = await getJob(item.jobId);
      if (job.status === "completed" && job.download_url) {
        triggerBrowserDownload(job.download_url);
        toast({ title: "Mengunduh ulang...", description: job.filename ?? item.title, variant: "info" });
      } else if (job.status === "expired") {
        setNow(Date.now());
        toast({
          title: "File sudah dibersihkan",
          description: "File dihapus otomatis dari server setelah 30 menit. Silakan proses ulang.",
          variant: "error",
        });
      } else if (job.status === "failed") {
        toast({
          title: "File tidak tersedia",
          description: job.error ?? "Proses sebelumnya gagal. Silakan proses ulang.",
          variant: "error",
        });
      } else {
        toast({ title: "File masih diproses", description: "Tunggu sebentar lalu coba lagi.", variant: "info" });
      }
    } catch (error) {
      const apiError = toApiError(error);
      const expired = apiError.status === 404 || apiError.status === 410;
      if (expired) setNow(Date.now());
      toast({
        title: "Tidak bisa mengunduh ulang",
        description: expired
          ? "File sudah dibersihkan otomatis dari server. Silakan proses ulang."
          : apiError.message,
        variant: "error",
      });
    } finally {
      setCheckingId(null);
    }
  };

  const handleDelete = (item: HistoryItem) => {
    removeHistory(item.id);
    toast({
      title: "Riwayat dihapus",
      description: "Catatan dihapus dari browser ini. File di server tetap dibersihkan otomatis.",
      variant: "info",
    });
  };

  const confirmClear = () => {
    setConfirmOpen(false);
    clearHistory();
    setFilter("all");
    setQuery("");
    toast({
      title: "Riwayat dibersihkan",
      description: "Semua catatan riwayat di browser ini sudah dihapus.",
      variant: "success",
    });
  };

  const resetFilters = () => {
    setFilter("all");
    setQuery("");
  };

  const hasItems = items.length > 0;

  return (
    <section id="history" className="scroll-mt-20 border-b-[3px] border-ink bg-cream py-16 sm:py-20 lg:py-24">
      <div className="shell">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            tag="04 — Riwayat"
            tagClassName="bg-pink text-ink"
            title={
              <>
                Riwayat unduhan,{" "}
                <span className="text-violet">tersimpan di perangkatmu.</span>
              </>
            }
            description="Semua file yang pernah kamu proses tercatat di localStorage browser ini — bukan di server kami. Unduh lagi selama masa simpan 30 menit belum lewat."
          />
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={!loaded || !hasItems}
            className="btn-pop inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-xl border-[3px] border-ink bg-orange-soft px-4 py-3 font-mono text-xs font-bold uppercase tracking-wide shadow-brutal-sm disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none lg:self-auto"
          >
            <Eraser className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
            Hapus riwayat
          </button>
        </div>

        {/* stats */}
        <div className="mt-8 grid gap-3 sm:grid-cols-3 sm:gap-4">
          <StatCard
            icon={Library}
            label="Total item"
            value={String(items.length)}
            hint={items.length ? "Tersimpan di browser ini" : "Belum ada aktivitas"}
            iconClass="bg-lime text-ink"
          />
          <StatCard
            icon={HardDrive}
            label="Total ukuran"
            value={totalSize > 0 ? formatBytes(totalSize) : "0 B"}
            hint="Akumulasi file yang diproses"
            iconClass="bg-violet text-white"
          />
          <StatCard
            icon={Download}
            label="Siap diunduh ulang"
            value={String(availableCount)}
            hint="Sebelum masa simpan 30 menit habis"
            iconClass="bg-orange text-ink"
          />
        </div>

        {/* card */}
        <div className="mt-5 overflow-hidden rounded-2xl border-[3px] border-ink bg-paper shadow-brutal-lg">
          <div className="flex flex-col gap-3 border-b-[3px] border-ink bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter riwayat">
              {FILTERS.map((option) => {
                const active = filter === option.id;
                return (
                  <PillButton
                    key={option.id}
                    tone="ink"
                    selected={active}
                    onClick={() => setFilter(option.id)}
                    className="gap-1.5"
                  >
                    {option.label}
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none",
                        active ? "bg-lime text-ink" : "bg-cream text-ink/60",
                      )}
                    >
                      {counts[option.id]}
                    </span>
                  </PillButton>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/45"
                strokeWidth={2.4}
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari judul, format, platform..."
                aria-label="Cari di riwayat"
                className="w-full rounded-lg border-2 border-ink bg-cream py-2.5 pl-9 pr-9 font-mono text-xs font-semibold shadow-brutal-sm transition-colors placeholder:text-ink/35 focus:bg-white"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Bersihkan pencarian"
                  className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md border-2 border-ink bg-white transition-colors hover:bg-orange-soft"
                >
                  <X className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          {/* body */}
          {!loaded ? (
            <div className="space-y-3 p-5" aria-busy="true" aria-live="polite">
              <div className="skeleton h-14 w-full rounded-xl" />
              <div className="skeleton h-14 w-full rounded-xl" />
              <div className="skeleton h-14 w-full rounded-xl" />
            </div>
          ) : !hasItems ? (
            <div className="flex flex-col items-center px-6 py-12 text-center sm:py-16">
              <span className="flex h-20 w-20 -rotate-3 items-center justify-center rounded-2xl border-[3px] border-ink bg-violet-soft shadow-brutal-md">
                <HistoryIcon className="h-9 w-9 text-violet" strokeWidth={2.2} aria-hidden="true" />
              </span>
              <h3 className="mt-6 text-2xl leading-tight sm:text-3xl">Belum ada riwayat.</h3>
              <p className="mt-2 max-w-md text-sm font-medium leading-relaxed text-ink/60 sm:text-base">
                Setelah kamu mengunduh video, audio, GIF, subtitle, thumbnail, atau memakai
                konverter dan trimmer, semuanya akan muncul di sini.
              </p>
              <button
                type="button"
                onClick={focusUrlInput}
                className="btn-pop mt-6 inline-flex items-center gap-2 rounded-xl border-[3px] border-ink bg-violet px-5 py-3.5 font-display text-sm font-bold uppercase tracking-wide text-white shadow-brutal"
              >
                Mulai unduh sekarang
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-12 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-2xl border-[3px] border-ink bg-orange-soft shadow-brutal-sm">
                <Search className="h-7 w-7" strokeWidth={2.4} aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-xl leading-tight sm:text-2xl">Tidak ada yang cocok.</h3>
              <p className="mt-2 max-w-sm text-sm font-medium leading-relaxed text-ink/60">
                Coba kata kunci lain atau ganti filter jenis riwayat.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="btn-pop mt-5 inline-flex items-center gap-2 rounded-xl border-[3px] border-ink bg-white px-4 py-3 font-mono text-xs font-bold uppercase tracking-wide shadow-brutal-sm"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2.8} aria-hidden="true" />
                Reset filter
              </button>
            </div>
          ) : (
            <>
              {/* desktop table (scrolls horizontally if the card is narrower than the table) */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[900px] border-collapse text-left">
                  <thead>
                    <tr className="border-b-[3px] border-ink bg-cream/70 font-mono text-[10px] uppercase tracking-[0.12em] text-ink/55">
                      <th scope="col" className="px-4 py-3 font-bold">File</th>
                      <th scope="col" className="px-3 py-3 font-bold">Jenis</th>
                      <th scope="col" className="px-3 py-3 font-bold">Format</th>
                      <th scope="col" className="px-3 py-3 font-bold">Ukuran</th>
                      <th scope="col" className="px-3 py-3 font-bold">Waktu</th>
                      <th scope="col" className="px-4 py-3 text-right font-bold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((item) => {
                      const expired = isHistoryExpired(item, now);
                      const Icon = itemIcon(item);
                      const host = hostOf(item.sourceUrl);
                      const busy = checkingId === item.id;
                      return (
                        <tr
                          key={item.id}
                          className="border-b-2 border-ink/10 transition-colors last:border-b-0 hover:bg-cream/60"
                        >
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-3">
                              <span
                                className={cn(
                                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-ink",
                                  tileClass(item.kind),
                                )}
                              >
                                <Icon className="h-[18px] w-[18px]" strokeWidth={2.5} aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <p className="max-w-[290px] truncate text-sm font-bold" title={item.title}>
                                  {item.title}
                                </p>
                                <p className="mt-0.5 max-w-[290px] truncate font-mono text-[10px] font-semibold text-ink/50">
                                  {item.quality ?? "—"}
                                  {host ? ` · ${host}` : ""}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3.5">
                            <span className="inline-flex whitespace-nowrap rounded-md border-2 border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.06em]">
                              {kindLabel(item.kind)}
                            </span>
                          </td>
                          <td className="px-3 py-3.5">
                            <span className="rounded-md border-2 border-ink bg-lime px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                              {item.format}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 font-mono text-xs font-bold tabular-nums">
                            {formatBytes(item.size)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5">
                            <span className="font-mono text-xs font-semibold" title={formatDateTimeID(item.createdAt)}>
                              {relativeTimeID(item.createdAt, now)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center justify-end gap-2">
                              {expired ? (
                                <span
                                  title="File sudah dibersihkan otomatis dari server (masa simpan 30 menit)."
                                  className="whitespace-nowrap rounded-lg border-2 border-ink/20 bg-cream px-2.5 py-2 font-mono text-[10px] font-bold uppercase tracking-wide text-ink/40"
                                >
                                  Kedaluwarsa
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleRedownload(item)}
                                  disabled={checkingId !== null}
                                  title="Unduh lagi dari server"
                                  className="btn-pop inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border-2 border-ink bg-lime px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-wide text-ink shadow-brutal-sm transition-colors hover:bg-lime-soft disabled:cursor-wait disabled:opacity-60 disabled:shadow-none"
                                >
                                  {busy ? (
                                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2.8} aria-hidden="true" />
                                  ) : (
                                    <Download className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden="true" />
                                  )}
                                  Unduh lagi
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                aria-label={`Hapus riwayat: ${item.title}`}
                                title="Hapus dari riwayat"
                                className="btn-pop flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-white shadow-brutal-sm transition-colors hover:bg-orange-soft"
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* cards for small screens and tablets */}
              <ul className="divide-y-2 divide-ink/10 lg:hidden">
                {filtered.map((item) => {
                  const expired = isHistoryExpired(item, now);
                  const Icon = itemIcon(item);
                  const host = hostOf(item.sourceUrl);
                  const busy = checkingId === item.id;
                  return (
                    <li key={item.id} className="p-4">
                      <div className="flex items-start gap-3">
                        <span
                          className={cn(
                            "mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-ink",
                            tileClass(item.kind),
                          )}
                        >
                          <Icon className="h-[18px] w-[18px]" strokeWidth={2.5} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-bold leading-snug">{item.title}</p>
                          <p className="mt-0.5 break-words font-mono text-[10px] font-semibold text-ink/50">
                            {item.quality ?? "—"}
                            {host ? ` · ${host}` : ""}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md border-2 border-ink bg-lime px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                              {item.format}
                            </span>
                            <span className="rounded-md border-2 border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold">
                              {formatBytes(item.size)}
                            </span>
                            <span className="font-mono text-[10px] font-semibold text-ink/50">
                              {relativeTimeID(item.createdAt, now)} · {kindLabel(item.kind)}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          aria-label={`Hapus riwayat: ${item.title}`}
                          className="btn-pop flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-white shadow-brutal-sm transition-colors hover:bg-orange-soft"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                        </button>
                      </div>
                      <div className="mt-3 pl-[52px]">
                        {expired ? (
                          <span className="inline-flex rounded-lg border-2 border-ink/20 bg-cream px-2.5 py-2 font-mono text-[10px] font-bold uppercase tracking-wide text-ink/40">
                            Kedaluwarsa
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleRedownload(item)}
                            disabled={checkingId !== null}
                            className="btn-pop inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-lime px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-wide text-ink shadow-brutal-sm disabled:cursor-wait disabled:opacity-60 disabled:shadow-none"
                          >
                            {busy ? (
                              <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2.8} aria-hidden="true" />
                            ) : (
                              <Download className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden="true" />
                            )}
                            Unduh lagi
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          <div className="flex flex-col gap-1.5 border-t-[3px] border-ink bg-cream/70 px-4 py-3 text-[11px] font-medium leading-relaxed text-ink/55 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <span className="flex items-start gap-1.5">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
              Riwayat hanya tersimpan di localStorage browser ini dan tidak pernah dikirim ke server.
            </span>
            <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-ink/45">
              File di server dihapus otomatis · 30 menit
            </span>
          </div>
        </div>
      </div>

      {/* confirm modal */}
      {confirmOpen ? (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-history-title"
            aria-describedby="clear-history-desc"
            className="fade-up w-full max-w-md rounded-2xl border-[3px] border-ink bg-paper p-6 shadow-brutal-xl"
          >
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 -rotate-3 items-center justify-center rounded-xl border-[3px] border-ink bg-orange shadow-brutal-sm">
                <AlertTriangle className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
              </span>
              <div>
                <h3 id="clear-history-title" className="text-2xl leading-tight">
                  Hapus semua riwayat?
                </h3>
                <p id="clear-history-desc" className="mt-2 text-sm font-medium leading-relaxed text-ink/65">
                  Sebanyak <b>{items.length}</b> catatan riwayat akan dihapus dari browser ini.
                  File yang sudah terunduh ke perangkatmu tidak terpengaruh, dan file di server tetap
                  dibersihkan otomatis.
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmOpen(false)}
                className="btn-pop rounded-xl border-[3px] border-ink bg-white px-4 py-3 font-mono text-xs font-bold uppercase tracking-wide shadow-brutal-sm"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmClear}
                className="btn-pop inline-flex items-center justify-center gap-2 rounded-xl border-[3px] border-ink bg-orange px-4 py-3 font-mono text-xs font-bold uppercase tracking-wide text-ink shadow-brutal"
              >
                <Eraser className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
                Ya, hapus semua
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
