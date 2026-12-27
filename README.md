# UNDUHIN — All-in-One Media Downloader & Utility Tools

Website all-in-one bergaya **Neobrutalism** untuk mengunduh media publik non-DRM, mengekstrak subtitle & thumbnail, mengonversi file lokal, memotong klip, dan menyimpan riwayat di browser.

| Bagian | Teknologi |
| --- | --- |
| Frontend | Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 3 · Lucide |
| Backend | FastAPI · Uvicorn · yt-dlp · FFmpeg / ffprobe |
| Penyimpanan | File sementara per-job di disk (TTL 30 menit) + `localStorage` untuk riwayat |

---

## Fitur

- **Downloader** — tempel link publik, deteksi otomatis + pratinjau metadata (judul, channel, durasi, thumbnail), lalu pilih format:
  - Video **MP4** 360p / 480p / 720p / 1080p
  - Audio **MP3 / WAV / M4A** 128 / 192 / 320 kbps
  - **GIF** 10 / 15 / 20 fps dengan lebar 320 / 480 / 640 px (maks. 30 detik, trim otomatis aktif)
- **Mini Trimmer** — potong klip (maks. 15 menit) sebelum diunduh, dengan preset cepat dan input waktu manual, langsung dari link maupun file lokal.
- **Konverter Lokal** — drag-and-drop file (maks. 100 MB): video/audio → MP3, WAV, M4A, MP4, GIF; gambar → PNG. Format target menyesuaikan otomatis dengan jenis file.
- **Ekstraktor** — subtitle `.vtt` (bahasa bisa dipilih) dan thumbnail resolusi tertinggi.
- **Smart History** — tersimpan di `localStorage` (`unduhin:history:v1`): filter jenis, pencarian, unduh ulang selama file belum kedaluwarsa, hapus item, dan tombol **Hapus riwayat** dengan dialog konfirmasi.
- **Status Server** — chip di navbar menampilkan kondisi backend + versi yt-dlp dan jumlah tugas aktif.
- **UI Neobrutalism** — kanvas `#F4F4F0`, tinta hitam, violet `#7C3AED`, lime `#C6F62D`, oranye `#FF6B00`; border tebal, hard shadow, efek tekan; heading Space Grotesk + label/input JetBrains Mono.

---

## Struktur Proyek

```
unduhin/
├─ backend/
│  ├─ app/
│  │  ├─ main.py       # 11 route FastAPI, error handler, upload streaming
│  │  ├─ config.py     # Settings + pemuat backend/.env
│  │  ├─ security.py   # validasi URL + anti-SSRF, rate limiter per-IP
│  │  ├─ models.py     # model request Pydantic (allow-list ketat)
│  │  ├─ jobs.py       # JobManager in-memory + thread pool + cleanup TTL
│  │  ├─ media.py      # wrapper yt-dlp / FFmpeg / ffprobe
│  │  ├─ pipeline.py   # alur kerja tiap jenis tugas
│  │  └─ errors.py     # AppError dengan kode error stabil
│  ├─ tests/           # 155 tes (pytest)
│  ├─ tmp/jobs/        # file kerja per-job (dibuat otomatis, dibersihkan)
│  ├─ .env.example
│  ├─ pytest.ini
│  ├─ requirements.txt
│  └─ requirements-dev.txt
├─ frontend/
│  ├─ app/             # layout, halaman utama, globals.css, icon
│  ├─ components/      # hero, downloader, converter, trimmer, history, faq, dll.
│  ├─ lib/             # api client, tipe, formatter
│  ├─ public/
│  ├─ next.config.ts   # rewrite /api/* → BACKEND_URL
│  └─ package.json
├─ .gitignore
└─ README.md
```

---

## Prasyarat

- **Node.js 20.9+** (diuji di Node 24)
- **Python 3.11+** (diuji di Python 3.12)
- **FFmpeg & ffprobe** tersedia di `PATH`
  - Windows: `winget install Gyan.FFmpeg` atau `choco install ffmpeg`
  - macOS: `brew install ffmpeg`
  - Linux: `sudo apt install ffmpeg`
- **yt-dlp** sudah termasuk dalam `requirements.txt` dan dipanggil lewat `python -m yt_dlp` (tidak perlu install global).

---

## Menjalankan Aplikasi

Butuh **dua terminal**: satu untuk backend (port `8000`), satu untuk frontend (port `3000`).

### 1. Backend

**Windows (PowerShell)**

```powershell
cd unduhin\backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**macOS / Linux**

```bash
cd unduhin/backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
cp .env.example .env
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Saat start, log akan menampilkan status mesin:

```
Unduhin API ready | ffmpeg=True ffprobe=True yt-dlp=2026.12.12 | TTL=30 min
```

> **Penting:** jalankan Uvicorn dengan **satu worker** (default). Status tugas disimpan di memori proses, jadi `--workers 2+` tidak didukung.

Cek cepat: `http://127.0.0.1:8000/api/health` · Dokumentasi interaktif: `http://127.0.0.1:8000/api/docs`

### 2. Frontend

```powershell
cd unduhin\frontend
npm install
npm run dev
```

Buka **http://localhost:3000**. Semua request frontend ke `/api/*` diteruskan otomatis ke backend lewat rewrite Next.js (`BACKEND_URL`, default `http://127.0.0.1:8000`).

### Build Produksi

```powershell
# backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# frontend
npm run build
npm run start
```

Untuk produksi di belakang reverse proxy (Nginx/Caddy), arahkan `/api/*` ke backend dan sisanya ke frontend, aktifkan `TRUST_PROXY=true` di `.env` backend agar rate limit memakai IP asli klien, dan sesuaikan `FRONTEND_ORIGINS` bila frontend memanggil backend langsung.

---

## Konfigurasi

### Backend — `backend/.env`

`.env` dimuat otomatis saat import `app.config`. Variabel environment yang sudah ada selalu menang, dan nilai kosong berarti memakai default. Salin dari `.env.example` lalu sesuaikan.

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `UNDUHIN_DEBUG` | `false` | Log level DEBUG |
| `FRONTEND_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Origin CORS (dipisah koma) |
| `UNDUHIN_TMP_DIR` | `backend/tmp` | Lokasi file sementara |
| `FILE_TTL_MINUTES` | `30` | Masa simpan file sebelum dihapus otomatis |
| `CLEANUP_INTERVAL_SECONDS` | `300` | Interval sapu file kedaluwarsa (min. 15 dtk) |
| `FFMPEG_BIN` / `FFPROBE_BIN` | auto (`PATH`) | Path biner bila tidak di `PATH` |
| `YTDLP_BIN` | `python -m yt_dlp` | Path biner yt-dlp opsional |
| `MAX_UPLOAD_MB` | `100` | Batas ukuran upload konversi/trim |
| `MAX_MEDIA_MINUTES` | `60` | Durasi maksimum unduhan penuh (tanpa trim) |
| `MAX_CLIP_MINUTES` | `15` | Panjang maksimum potongan klip (link & lokal) |
| `MAX_SOURCE_MINUTES` | `15` | Durasi maksimum sumber untuk konversi/trim lokal |
| `MAX_GIF_SECONDS` | `30` | Durasi maksimum GIF |
| `MAX_DOWNLOAD_MB` | `1024` | Ukuran maksimum satu file hasil unduhan |
| `INFO_TIMEOUT_SECONDS` | `60` | Timeout pengambilan metadata |
| `DOWNLOAD_TIMEOUT_SECONDS` | `600` | Timeout proses unduh |
| `FFMPEG_TIMEOUT_SECONDS` | `600` | Timeout proses FFmpeg |
| `MAX_CONCURRENT_JOBS` | `2` | Jumlah tugas berat paralel |
| `TRUST_PROXY` | `false` | Pakai `X-Forwarded-For` (hanya di belakang proxy milikmu) |
| `RATE_LIMIT_DEFAULT` / `_INFO` / `_JOBS` / `_STATUS` / `_UPLOADS` | `90` / `20` / `15` / `300` / `8` | Batas request per menit per IP |

### Frontend

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `BACKEND_URL` | `http://127.0.0.1:8000` | Tujuan rewrite `/api/*` di `next.config.ts` (server-side) |
| `NEXT_PUBLIC_API_BASE` | `""` (same-origin) | Base URL API bila frontend memanggil backend langsung (butuh CORS) |

---

## Ringkasan API

Semua endpoint di bawah prefix `/api`. Error memakai format konsisten:

```json
{ "detail": { "code": "ERROR_CODE", "message": "Pesan untuk pengguna" } }
```

| Metode | Path | Body / Form | Respons |
| --- | --- | --- | --- |
| `GET` | `/api/health` | — | Status server, versi tool, limit, jumlah tugas aktif |
| `GET` | `/api` | — | Info API |
| `GET` | `/api/docs` | — | Swagger UI |
| `POST` | `/api/info` | `{ url }` | Metadata publik: judul, uploader, durasi, thumbnail, daftar subtitle & format tersedia |
| `POST` | `/api/download` | `{ url, mode: video\|audio\|gif, video_quality, audio_format, audio_bitrate, gif_fps, gif_width, trim_start?, trim_end? }` | `202 { job_id, status }` |
| `POST` | `/api/extract/thumbnail` | `{ url }` | `202 { job_id, status }` |
| `POST` | `/api/extract/subtitle` | `{ url, lang, auto? }` | `202 { job_id, status }` |
| `POST` | `/api/convert` | multipart: `file`, `target: mp3\|mp4\|gif\|png\|wav\|m4a`, `audio_bitrate`, `gif_fps`, `gif_width` | `202 { job_id, status }` |
| `POST` | `/api/trim` | multipart: `file`, `start`, `end` (detik) | `202 { job_id, status }` |
| `GET` | `/api/jobs/{job_id}` | — | Status tugas: `queued \| processing \| completed \| failed \| expired`, progres, nama file, ukuran, error |
| `GET` | `/api/jobs/{job_id}/download` | — | File hasil (`Content-Disposition: attachment`) |

**Alur kerja:** kirim request pembuat tugas → terima `job_id` → polling `GET /api/jobs/{job_id}` sampai `completed`/`failed` → unduh lewat `/api/jobs/{job_id}/download` sebelum TTL habis.

Kode status penting: `410 JOB_EXPIRED` (file sudah dibersihkan), `409 JOB_NOT_READY`, `422` (validasi / batas durasi), `429` (rate limit, sertakan header `Retry-After`), `400` (URL tidak valid / diblokir).

---

## Batas & Pembersihan Otomatis

| Aturan | Nilai default |
| --- | --- |
| Ukuran upload (konversi & trim) | 100 MB |
| Durasi media penuh (tanpa trim) | 60 menit |
| Panjang klip (trim link & lokal) | 15 menit (min. 0,5 detik) |
| Durasi GIF | 30 detik |
| Ukuran hasil unduhan | 1 GB |
| Tugas berat paralel | 2 |
| Masa simpan file di server | 30 menit, lalu dihapus otomatis oleh cleanup loop |

File kerja tiap tugas berada di `backend/tmp/jobs/{job_id}/` dan dihapus seluruhnya saat kedaluwarsa atau saat server dimatikan.

---

## Keamanan & Kepatuhan

- **Hanya media publik non-DRM.** Tidak ada mekanisme bypass DRM, login, atau konten berbayar. Domain layanan berlangganan (Netflix, Spotify, Disney+, dll.) ditolak sejak awal.
- **Tanpa shell.** yt-dlp dan FFmpeg selalu dijalankan dengan array argumen (`shell=False`); seluruh nilai dari pengguna divalidasi terhadap allow-list ketat di `models.py` (kualitas, bitrate, fps, lebar GIF, kode bahasa).
- **Anti-SSRF.** URL wajib `http`/`https`, hanya port standar (80/443), hostname di-resolve dan semua IP hasil resolusi harus publik (menolak loopback, privat, link-local, CGNAT, multicast, reserved, dan rentang IPv6 khusus). URL dinormalisasi tanpa port default.
- **Rate limiting per IP** dengan sliding window: 20/menit untuk info, 15/menit untuk pembuatan tugas, 8/menit untuk upload, 300/menit untuk polling status, 90/menit default. Melebihi batas → `429` + `Retry-After`.
- **Upload streaming** ke disk dengan batas ukuran (ditambah toleransi overhead multipart) dan validasi ekstensi + isi media lewat `ffprobe`.
- **Tugas latar belakang** dijalankan di thread pool agar event loop tetap responsif; state publik tidak membocorkan path internal server.
- **Privasi riwayat.** Riwayat hanya tersimpan di `localStorage` browser pengguna; menghapus riwayat tidak memengaruhi file yang sudah terunduh.

Gunakan hanya untuk mengunduh konten yang kamu miliki atau yang diizinkan oleh pemilik hak cipta dan sesuai ketentuan layanan sumber.

---

## Pengujian

```powershell
cd unduhin\backend
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest
```

- 155 tes dikumpulkan: keamanan URL/anti-SSRF, validasi model, rate limiter, manajemen tugas & cleanup, error handler API, serta integrasi.
- 4 tes integrasi bertanda `network` di-skip secara default. Untuk menjalankannya (butuh internet):

```powershell
$env:UNDUHIN_RUN_NETWORK_TESTS = "1"
.\.venv\Scripts\python.exe -m pytest
```

Frontend:

```powershell
cd unduhin\frontend
npm run typecheck
npm run build
```

---

## Troubleshooting

| Masalah | Solusi |
| --- | --- |
| Chip status menampilkan **SERVER OFFLINE** | Pastikan backend berjalan di port 8000, atau ubah `BACKEND_URL` lalu restart frontend. |
| `/api/health` mengembalikan `degraded` | FFmpeg/ffprobe tidak ditemukan. Install FFmpeg, pastikan ada di `PATH`, atau set `FFMPEG_BIN`/`FFPROBE_BIN` di `.env`. |
| Unduhan YouTube gagal / format berubah | yt-dlp sering perlu diperbarui: `.\.venv\Scripts\python.exe -m pip install -U yt-dlp`, lalu restart backend. |
| Subtitle atau thumbnail tidak tersedia | Sumber tidak menyediakan subtitle/thumbnail publik untuk media tersebut (misalnya MP4 langsung). |
| `429 Terlalu banyak permintaan` | Tunggu sesuai `Retry-After` (hitungan per menit per IP). |
| File sudah tidak bisa diunduh ulang | Masa simpan 30 menit habis; file sudah dihapus otomatis. Proses ulang link/file. |
| `410 / file hilang setelah restart` | Status tugas hanya ada di memori; setelah restart, tugas lama dianggap kedaluwarsa. |
| Port 3000/8000 sudah dipakai | Hentikan proses lain di port tersebut, atau jalankan dengan port lain (sesuaikan `next.config.ts` / `BACKEND_URL`). |
| Error CORS saat memakai `NEXT_PUBLIC_API_BASE` | Tambahkan origin frontend ke `FRONTEND_ORIGINS` di `backend/.env`, lalu restart backend. |
