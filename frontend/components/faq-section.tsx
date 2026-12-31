"use client";

import { useState } from "react";
import {
  ChevronDown,
  CircleHelp,
  Clock,
  Copyright,
  MessageCircleQuestion,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/format";
import { SectionHeader } from "./ui";

interface FaqItem {
  question: string;
  answer: React.ReactNode;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: "Apakah Unduhin gratis dan perlu daftar akun?",
    answer: (
      <>
        Gratis dan tanpa login. Tidak ada akun, email, atau aplikasi yang perlu dipasang — cukup
        buka halaman ini, tempel link media publik, lalu unduh. Riwayat aktivitasmu disimpan di{" "}
        <b>localStorage browser</b>, bukan di database kami.
      </>
    ),
  },
  {
    question: "Link apa saja yang bisa diproses?",
    answer: (
      <>
        Media publik non-DRM yang didukung yt-dlp: video/audio dari platform populer (YouTube,
        Vimeo, X/Twitter, TikTok, Instagram publik, Reddit, SoundCloud, dan ribuan situs lain),
        serta tautan file langsung <code className="rounded bg-ink px-1.5 py-0.5 font-mono text-[11px] text-lime">.mp4</code>,{" "}
        <code className="rounded bg-ink px-1.5 py-0.5 font-mono text-[11px] text-lime">.mp3</code>,{" "}
        <code className="rounded bg-ink px-1.5 py-0.5 font-mono text-[11px] text-lime">.m3u8</code>{" "}
        yang bisa diakses tanpa login. Konten berbayar, privat, DRM (Netflix, Spotify, Disney+, dll.),
        atau siaran langsung yang belum selesai tidak didukung.
      </>
    ),
  },
  {
    question: "Format apa yang tersedia?",
    answer: (
      <>
        <ul className="space-y-1.5">
          <li>
            <b>Video:</b> MP4 (H.264 + AAC) dengan pilihan kualitas 360p, 480p, 720p, dan 1080p —
            mengikuti resolusi sumber, tanpa memperbesar video kecil.
          </li>
          <li>
            <b>Audio:</b> MP3 128/192/320 kbps, M4A 128/192/320 kbps, dan WAV tanpa kompresi.
          </li>
          <li>
            <b>GIF:</b> 10/15/20 fps dengan lebar 320/480/640 px, durasi maksimal 30 detik.
          </li>
          <li>
            <b>Ekstra:</b> thumbnail resolusi tertinggi (JPG) dan subtitle berformat{" "}
            <code className="rounded bg-ink px-1.5 py-0.5 font-mono text-[11px] text-lime">.vtt</code>.
          </li>
        </ul>
      </>
    ),
  },
  {
    question: "Bagaimana cara memotong klip sebelum mengunduh?",
    answer: (
      <>
        Setelah preview muncul, aktifkan tombol <b>Potong klip dulu</b>, lalu geser dua tuas atau
        ketik waktu mulai/selesai (presisi 0,1 detik). Kamu juga bisa memakai preset 5, 10, atau 15
        detik. Untuk mode GIF, trimmer otomatis aktif karena GIF dibatasi 30 detik. Ingin memotong
        file yang ada di perangkatmu? Gunakan{" "}
        <a href="#trimmer" className="link-underline font-bold">
          Trimmer lokal
        </a>{" "}
        dengan preview video langsung.
      </>
    ),
  },
  {
    question: "Kenapa link saya gagal diproses?",
    answer: (
      <>
        Penyebab paling umum: konten privat atau berbayar, video ber-DRM, link sudah kedaluwarsa,
        atau platform meminta verifikasi login/bot. Alamat lokal dan privat (localhost, IP internal,
        metadata cloud) sengaja diblokir demi keamanan. Jika yt-dlp di server tertinggal dari
        perubahan platform, perbarui dengan{" "}
        <code className="rounded bg-ink px-1.5 py-0.5 font-mono text-[11px] text-lime">
          pip install -U yt-dlp
        </code>
        .
      </>
    ),
  },
  {
    question: "Apakah file saya aman? Berapa lama disimpan di server?",
    answer: (
      <>
        Semua file diproses sementara di folder kerja terisolasi dan <b>dihapus otomatis setelah 30
        menit</b>. Nama file disanitasi, perintah dijalankan tanpa shell, dan setiap alamat IP
        dibatasi lajunya agar server tidak disalahgunakan. Konversi lokal dan trimmer juga memakai
        jalur yang sama: unggah → proses → unduh → dibersihkan.
      </>
    ),
  },
  {
    question: "Apakah ada batas ukuran dan durasi?",
    answer: (
      <>
        Ada, agar server tetap cepat untuk semua orang:
        <ul className="mt-1.5 space-y-1.5">
          <li>• Unggahan konverter/trimmer: maksimal <b>100 MB</b>.</li>
          <li>• Durasi klip: maksimal <b>15 menit</b> (sumber hingga <b>3 jam</b> untuk unduhan link).</li>
          <li>• GIF: maksimal <b>30 detik</b>.</li>
          <li>• Ukuran hasil unduhan: maksimal <b>2 GB</b>.</li>
          <li>• Dua tugas berat berjalan bersamaan; sisanya masuk antrean otomatis.</li>
        </ul>
      </>
    ),
  },
  {
    question: "Apakah saya boleh mengunduh video apa pun?",
    answer: (
      <>
        Tidak. Unduhin hanya untuk <b>konten milikmu sendiri, berlisensi terbuka (Creative
        Commons), atau yang diizinkan pemiliknya</b>. Kamu bertanggung jawab penuh mematuhi
        ketentuan layanan platform, hak cipta, dan hukum yang berlaku. Jangan gunakan alat ini untuk
        mendistribusikan ulang karya orang lain tanpa izin.
      </>
    ),
  },
];

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="relative scroll-mt-20 overflow-hidden border-b-[3px] border-ink bg-cream bg-grid py-16 sm:py-20 lg:py-24"
    >
      <div className="shell relative">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-14">
          {/* left intro */}
          <div className="lg:sticky lg:top-28 lg:self-start">
            <SectionHeader
              tag="06 — FAQ"
              tagClassName="bg-orange text-ink"
              title={
                <>
                  Masih ada yang{" "}
                  <span className="text-violet">mau ditanyakan?</span>
                </>
              }
              description="Jawaban singkat untuk pertanyaan yang paling sering muncul soal format, batas, keamanan, dan penggunaan yang bertanggung jawab."
            />

            <div className="mt-7 hidden flex-col gap-3 lg:flex">
              <div className="flex items-start gap-3 rounded-xl border-2 border-ink bg-white p-3.5 shadow-brutal-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-lime">
                  <Clock className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-bold">File dihapus otomatis</p>
                  <p className="text-xs font-medium leading-relaxed text-ink/60">
                    Masa simpan 30 menit sejak file selesai dibuat.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-xl border-2 border-ink bg-white p-3.5 shadow-brutal-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-violet text-white">
                  <ShieldCheck className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-bold">Tanpa shell, tanpa SSRF</p>
                  <p className="text-xs font-medium leading-relaxed text-ink/60">
                    Argumen perintah terstruktur dan alamat internal diblokir.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* accordion */}
          <div>
            <div className="space-y-3">
              {FAQ_ITEMS.map((item, index) => {
                const open = openIndex === index;
                return (
                  <div
                    key={item.question}
                    className={cn(
                      "overflow-hidden rounded-xl border-[3px] border-ink bg-paper transition-shadow",
                      open ? "shadow-brutal-md" : "shadow-brutal-sm",
                    )}
                  >
                    <h3>
                      <button
                        type="button"
                        id={`faq-trigger-${index}`}
                        aria-expanded={open}
                        aria-controls={`faq-panel-${index}`}
                        onClick={() => setOpenIndex(open ? null : index)}
                        className={cn(
                          "flex w-full items-center gap-3.5 px-4 py-4 text-left transition-colors sm:px-5",
                          open ? "bg-lime" : "bg-paper hover:bg-cream",
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-ink font-mono text-xs font-bold",
                            open ? "bg-ink text-lime" : "bg-white text-ink",
                          )}
                        >
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span className="flex-1 text-balance text-base font-bold leading-snug tracking-[-0.02em] sm:text-lg">
                          {item.question}
                        </span>
                        <span
                          className={cn(
                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-ink transition-transform duration-200",
                            open ? "rotate-180 bg-white" : "bg-cream",
                          )}
                          aria-hidden="true"
                        >
                          <ChevronDown className="h-4 w-4" strokeWidth={3} />
                        </span>
                      </button>
                    </h3>
                    {open ? (
                      <div
                        id={`faq-panel-${index}`}
                        role="region"
                        aria-labelledby={`faq-trigger-${index}`}
                        className="fade-up border-t-[3px] border-ink px-4 py-4 text-sm font-medium leading-relaxed text-ink/75 sm:px-5 sm:pl-[68px] sm:text-[15px]"
                      >
                        {item.answer}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* responsible use callout */}
            <div className="mt-6 rounded-2xl border-[3px] border-ink bg-orange-soft p-5 shadow-brutal-md sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <span className="flex h-11 w-11 shrink-0 -rotate-3 items-center justify-center rounded-xl border-[3px] border-ink bg-orange shadow-brutal-sm">
                  <Copyright className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
                </span>
                <div>
                  <p className="flex items-center gap-2 text-base font-bold sm:text-lg">
                    Gunakan dengan bijak &amp; bertanggung jawab
                    <MessageCircleQuestion
                      className="hidden h-4 w-4 text-ink/40 sm:block"
                      strokeWidth={2.6}
                      aria-hidden="true"
                    />
                  </p>
                  <p className="mt-1.5 text-sm font-medium leading-relaxed text-ink/75">
                    Unduhin hanya untuk konten milikmu, berlisensi terbuka, atau yang memang
                    diizinkan untuk diunduh. Patuhi ketentuan layanan setiap platform dan
                    undang-undang hak cipta yang berlaku. Kami tidak menyimpan, menampung, atau
                    mendistribusikan ulang konten apa pun.
                  </p>
                </div>
              </div>
            </div>

            <p className="mt-5 flex items-start gap-2 text-xs font-medium leading-relaxed text-ink/50">
              <CircleHelp className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.4} aria-hidden="true" />
              Tidak menemukan jawabanmu? Buka berkas README proyek untuk detail teknis, batas
              konfigurasi, dan panduan troubleshooting.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
