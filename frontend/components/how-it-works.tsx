"use client";

import { ArrowDownToLine, Link2, SlidersHorizontal, Sparkles, Trash2 } from "lucide-react";
import { cn } from "@/lib/format";
import { SectionHeader } from "./ui";

const STEPS: Array<{
  number: string;
  title: string;
  description: string;
  time: string;
  icon: typeof Link2;
  tile: string;
  accent: string;
  rotate: string;
}> = [
  {
    number: "01",
    title: "Tempel link media publik",
    description:
      "Salin URL video, audio, atau halaman media publik lalu tempel di panel atas. Tekan Proses link — kami langsung membaca judul, durasi, dan format yang tersedia.",
    time: "± 2–6 detik",
    icon: Link2,
    tile: "bg-lime",
    accent: "bg-lime",
    rotate: "-rotate-1",
  },
  {
    number: "02",
    title: "Atur format & potong klip",
    description:
      "Pilih video MP4 hingga 1080p, audio MP3/WAV/M4A, atau GIF. Nyalakan trimmer mini kalau mau mengambil bagian tertentu saja, lalu tentukan kualitasnya.",
    time: "Sesukamu",
    icon: SlidersHorizontal,
    tile: "bg-violet text-white",
    accent: "bg-violet",
    rotate: "rotate-1",
  },
  {
    number: "03",
    title: "Proses otomatis, langsung terunduh",
    description:
      "Server mengerjakan tugas di latar belakang dengan progres real-time. Begitu selesai, file langsung terunduh ke perangkatmu dan tercatat di riwayat.",
    time: "Real-time",
    icon: ArrowDownToLine,
    tile: "bg-orange",
    accent: "bg-orange",
    rotate: "-rotate-1",
  },
  {
    number: "04",
    title: "Beres — file dibersihkan otomatis",
    description:
      "Tidak ada yang menumpuk di server. Semua file sementara dihapus otomatis setelah 30 menit, dan riwayat hanya tersimpan di browser milikmu.",
    time: "TTL 30 menit",
    icon: Trash2,
    tile: "bg-paper",
    accent: "bg-ink",
    rotate: "rotate-1",
  },
];

export function HowItWorks() {
  return (
    <section
      id="cara-kerja"
      className="relative scroll-mt-20 overflow-hidden border-b-[3px] border-ink bg-white bg-dots py-16 sm:py-20 lg:py-24"
    >
      <div className="shell relative">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            tag="05 — Cara kerja"
            tagClassName="bg-violet text-white"
            title={
              <>
                Dari link ke file,{" "}
                <span className="text-violet">cuma empat langkah.</span>
              </>
            }
            description="Tanpa instal aplikasi, tanpa daftar akun, tanpa iklan yang mengganggu. Semua proses berat dikerjakan server di belakang layar."
          />
          <div className="flex shrink-0 items-center gap-2 lg:pb-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border-2 border-ink bg-ink px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-lime shadow-brutal-sm">
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden="true" />
              Rata-rata selesai &lt; 1 menit
            </span>
          </div>
        </div>

        <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            const isDark = step.accent === "bg-ink";
            return (
              <li key={step.number} className="relative">
                <div
                  className={cn(
                    "group flex h-full flex-col rounded-2xl border-[3px] border-ink bg-cream p-5 shadow-brutal-md transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-brutal-lg",
                    step.rotate,
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={cn(
                        "flex h-12 w-12 items-center justify-center rounded-xl border-[3px] border-ink shadow-brutal-sm",
                        step.tile,
                      )}
                    >
                      <Icon className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
                    </span>
                    <span className="font-display text-5xl font-bold leading-none tracking-[-0.06em] text-ink/15">
                      {step.number}
                    </span>
                  </div>

                  <h3 className="mt-5 text-pretty text-xl leading-tight">{step.title}</h3>
                  <p className="mt-2.5 flex-1 text-sm font-medium leading-relaxed text-ink/65">
                    {step.description}
                  </p>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t-2 border-dashed border-ink/20 pt-3.5">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-ink/45">
                      Langkah {index + 1} dari 4
                    </span>
                    <span
                      className={cn(
                        "rounded-md border-2 border-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em]",
                        isDark ? "bg-ink text-lime" : "bg-white text-ink",
                      )}
                    >
                      {step.time}
                    </span>
                  </div>
                </div>

                {index < STEPS.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="absolute -right-[18px] top-1/2 z-10 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border-2 border-ink bg-white font-mono text-xs font-bold shadow-brutal-sm lg:flex"
                  >
                    →
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>

        <div className="mt-10 flex flex-col gap-3 rounded-2xl border-[3px] border-ink bg-lime p-5 shadow-brutal-md sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 -rotate-3 items-center justify-center rounded-xl border-[3px] border-ink bg-white shadow-brutal-sm">
              <Sparkles className="h-5 w-5 text-violet" strokeWidth={2.6} aria-hidden="true" />
            </span>
            <div>
              <p className="text-lg font-bold leading-tight sm:text-xl">
                Punya file di perangkat? Konverter &amp; trimmer lokal siap membantu.
              </p>
              <p className="mt-1 text-sm font-medium leading-relaxed text-ink/70">
                Ubah video jadi MP3, MOV jadi MP4, potong klip, atau konversi WebP ke PNG — tanpa
                perlu link.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <a
              href="#converter"
              className="btn-pop inline-flex items-center justify-center rounded-xl border-[3px] border-ink bg-ink px-4 py-3 font-mono text-xs font-bold uppercase tracking-wide text-lime shadow-brutal"
            >
              Buka konverter
            </a>
            <a
              href="#trimmer"
              className="btn-pop inline-flex items-center justify-center rounded-xl border-[3px] border-ink bg-white px-4 py-3 font-mono text-xs font-bold uppercase tracking-wide text-ink shadow-brutal"
            >
              Buka trimmer
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
