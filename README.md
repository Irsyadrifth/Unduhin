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
│  ├─ tests/           # 161 tes (pytest)
│  ├─ tmp/jobs/        # file kerja per-job (dibuat otomatis, dibersihkan)
│  ├─ Dockerfile       # image backend untuk Railway / Docker
│  ├─ railway.json     # konfigurasi deploy Railway (healthcheck /api/health)
│  ├─ .env.example
│  ├─ pytest.ini
│  ├─ requirements.txt
│  └─ requirements-dev.txt
├─ frontend/
│  ├─ app/             # layout, halaman utama, globals.css, icon
│  ├─ components/      # hero, downloader, converter, trimmer, history, faq, dll.
│  ├─ lib/             # api client, tipe, formatter
│  ├─ public/
│  ├─ .nvmrc           # Node.js 22 untuk build Railway
│  ├─ railway.json     # konfigurasi deploy Railway (Nixpacks)
│  ├─ next.config.ts   # rewrite /api/* → BACKEND_URL
│  └─ package.json
├─ deploy/
│  ├─ unduhin-backend.service   # contoh unit systemd untuk VPS
│  └─ nginx-unduhin.conf        # contoh reverse proxy Nginx + HTTPS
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
| `YTDLP_PROXY` | kosong | Proxy untuk semua trafik yt-dlp (mis. `http://user:pass@host:8080`); membantu bila IP server cloud ditantang anti-bot |
| `MAX_UPLOAD_MB` | `100` | Batas ukuran upload konversi/trim |
| `MAX_MEDIA_MINUTES` | `180` | Durasi maksimum unduhan penuh (tanpa trim), default 3 jam |
| `MAX_CLIP_MINUTES` | `15` | Panjang maksimum potongan klip (link & lokal) |
| `MAX_SOURCE_MINUTES` | `15` | Durasi maksimum sumber untuk konversi/trim lokal |
| `MAX_GIF_SECONDS` | `30` | Durasi maksimum GIF |
| `MAX_DOWNLOAD_MB` | `2048` | Ukuran maksimum satu file hasil unduhan (2 GB) |
| `INFO_TIMEOUT_SECONDS` | `60` | Timeout pengambilan metadata |
| `DOWNLOAD_TIMEOUT_SECONDS` | `600` | Timeout dasar proses unduh; otomatis diperpanjang untuk media panjang (± 1x durasi + 5 menit) |
| `FFMPEG_TIMEOUT_SECONDS` | `600` | Timeout dasar proses FFmpeg; otomatis diperpanjang (± 3x durasi + 5 menit) |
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
| Durasi media penuh (tanpa trim) | 180 menit (3 jam), atur lewat `MAX_MEDIA_MINUTES` |
| Panjang klip (trim link & lokal) | 15 menit (min. 0,5 detik) |
| Durasi GIF | 30 detik |
| Ukuran hasil unduhan | 2 GB, atur lewat `MAX_DOWNLOAD_MB` |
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

- 168 tes dikumpulkan: keamanan URL/anti-SSRF, validasi model, klasifikasi error yt-dlp (termasuk `BOT_CHECK`), batas durasi & timeout media panjang, jalur stream-copy video, rate limiter, manajemen tugas & cleanup, error handler API, serta integrasi.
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

## Deploy (Railway via GitHub)

Cara termudah tanpa mengelola server sendiri: satu project Railway berisi **dua service dari repo GitHub yang sama** — `backend` (Docker + FFmpeg + yt-dlp) dan `frontend` (Next.js) — yang terhubung lewat HTTPS.

```
Browser ──HTTPS──▶ frontend (Next.js, *.up.railway.app)
   │
   └──HTTPS (fetch/XHR langsung)──▶ backend (FastAPI + yt-dlp + FFmpeg, *.up.railway.app)
```

File yang sudah disiapkan di repo:

| File | Fungsi |
| --- | --- |
| `backend/Dockerfile` | Image Python 3.12 + FFmpeg + yt-dlp, user non-root, listen di `$PORT` |
| `backend/railway.json` | Builder Dockerfile + healthcheck `/api/health` |
| `backend/.dockerignore` | Mencegah `.venv`, `tmp`, `.env`, `tests` ikut terkirim saat build |
| `frontend/railway.json` | Build Nixpacks + start `npm run start` (mengikuti `PORT` dari Railway) |
| `frontend/.nvmrc` | Mengunci Node.js 22 saat build |

### 1. Buat project & service backend

1. Buka [railway.com](https://railway.com) → login dengan GitHub → **New Project** → **Deploy from GitHub repo** → pilih `Irsyadrifth/Unduhin` (izinkan akses repo bila diminta).
2. Klik service yang dibuat → **Settings** → ubah nama menjadi `backend`.
3. **Settings → Source** → **Root Directory** = `/backend`.
4. **Settings → Config-as-code** → **Config File Path** = `/backend/railway.json`. Ini wajib: file config Railway **tidak** mengikuti Root Directory, jadi tanpa path absolut ini Railway memakai builder default (Railpack) dan build gagal dengan `railpack process exited with an error`. Config ini yang mengaktifkan `backend/Dockerfile`, healthcheck `/api/health`, dan start command.
   - Alternatif tanpa config-as-code: di **Settings → Build** pilih **Builder** = `Dockerfile`, **Dockerfile Path** = `Dockerfile`.
5. Buka tab **Variables**, tambahkan:
   - `TRUST_PROXY=true` — agar rate limit memakai IP pengguna asli dari header `X-Forwarded-For` milik Railway.
   - `FRONTEND_ORIGINS=http://localhost:3000` — domain frontend ditambahkan di langkah 3.
6. **Settings → Networking → Generate Domain**. Jika diminta port, isi **8000**. Salin domain backend, misalnya `https://unduhin-backend-production.up.railway.app`.
7. Klik **⋮ → Redeploy** (perubahan Root Directory / Config File Path baru berlaku setelah deploy ulang), lalu cek `https://unduhin-backend-production.up.railway.app/api/health` → harus `"status":"ok"` dengan `ffmpeg: true`, `ffprobe: true`, `yt_dlp` terisi.

### 2. Tambah service frontend

1. Di project yang sama klik **+ Create** → **GitHub Repo** → pilih `Irsyadrifth/Unduhin` lagi.
2. **Settings** → nama service `frontend`.
3. **Settings → Source** → **Root Directory** = `/frontend`.
4. **Settings → Config-as-code** → **Config File Path** = `/frontend/railway.json` (mengaktifkan start command `npm run start` + restart policy).
5. Tab **Variables** → tambahkan `NEXT_PUBLIC_API_BASE=https://unduhin-backend-production.up.railway.app` (domain backend dari langkah 1, tanpa garis miring di akhir). Variabel `NEXT_PUBLIC_*` ditanam saat build — jika diubah nanti, klik **Redeploy**.
6. Klik **⋮ → Redeploy**, lalu **Settings → Networking → Generate Domain** (tidak perlu isi port; Railway mendeteksi dari `PORT`). Salin domain frontend, misalnya `https://unduhin-frontend-production.up.railway.app`.

### 3. Hubungkan CORS

Kembali ke service `backend` → **Variables** → ubah menjadi:

```env
FRONTEND_ORIGINS=https://unduhin-frontend-production.up.railway.app,http://localhost:3000
```

Railway otomatis redeploy setelah variabel diubah. Buka domain frontend — chip status harus **SERVER ONLINE** dan semua fitur (unduh, konversi, trim, riwayat) langsung berfungsi.

### Update berikutnya

Cukup `git push` ke branch `main` → Railway otomatis build & deploy kedua service.

### Catatan Railway

- **`railpack process exited with an error`** berarti Railway memakai builder default (Railpack), bukan konfigurasi kita. Penyebab tersering: **Config File Path** belum diisi `/backend/railway.json` (backend) atau `/frontend/railway.json` (frontend), atau **Root Directory** masih `/`. Perbaiki keduanya di **Settings**, lalu **⋮ → Redeploy**. Di backend, build log yang benar menampilkan langkah Docker (`apt-get install ffmpeg`, `pip install`), bukan "Detected Python / Using pip".
- Jalankan backend dengan **1 replica / 1 worker** (default). Status tugas ada di memori; jangan scale ke beberapa replica.
- Filesystem container bersifat sementara: file di `tmp` hilang saat restart dan tetap dibersihkan otomatis setelah 30 menit.
- Upload sampai 100 MB dan unduhan sampai 2 GB didukung; perhatikan pemakaian bandwidth/CPU/disk terhadap kuota paket Railway-mu.
- **Video panjang (di atas 1 jam):** default `MAX_MEDIA_MINUTES=180` (3 jam) dan `MAX_DOWNLOAD_MB=2048` (2 GB). Bisa diubah kapan saja lewat **Variables** service backend (railway redeploy otomatis). Jika video sumber sudah H.264 + AAC dengan tinggi ≤ kualitas yang dipilih, backend hanya menyalin stream (`-c copy`) ke MP4 sehingga selesai dalam hitungan detik; re-encode hanya dilakukan bila perlu downscale/konversi codec atau memotong klip. Untuk video 2–3 jam pilih 480p/720p agar hemat bandwidth dan disk.
- yt-dlp bisa ketinggalan versi: ubah pin `yt-dlp==...` di `backend/requirements.txt`, commit, push → Railway rebuild otomatis.
- **YouTube di IP cloud:** IP datacenter Railway sering ditantang YouTube dengan *"Sign in to confirm you're not a bot"*. Backend akan melaporkannya sebagai error `BOT_CHECK` (bukan `PRIVATE_OR_LOGIN`), karena videonya sebenarnya publik — yang diblokir adalah IP server. Opsi: (1) jalankan backend di PC/jaringan rumah lalu diekspos lewat Cloudflare Tunnel / ngrok, (2) set `YTDLP_PROXY` ke proxy residensial berbayar, atau (3) biarkan YouTube gagal di Railway dan andalkan sumber lain (media langsung, platform yang tidak menantang IP cloud, serta konverter/trimmer file lokal yang selalu jalan). Login/cookies sengaja tidak didukung agar tetap sesuai prinsip media publik non-DRM.
- Perbarui yt-dlp bila YouTube berubah: ubah pin di `backend/requirements.txt`, commit, push → Railway rebuild otomatis.

### Uji image backend secara lokal (opsional, butuh Docker)

```bash
cd backend
docker build -t unduhin-backend .
docker run --rm -p 8000:8000 -e FRONTEND_ORIGINS=http://localhost:3000 unduhin-backend
```

---

## Deploy alternatif (Vercel + VPS)

Alternatif bila ingin frontend di Vercel dan backend di VPS sendiri: **frontend di Vercel**, **backend di VPS**. Backend butuh proses yang berjalan lama (yt-dlp + FFmpeg), sehingga tidak bisa di-hosting di GitHub Pages atau serverless murni.

```
Browser ──HTTPS──▶ Vercel (Next.js, *.vercel.app)
   │
   └──HTTPS (fetch/XHR langsung)──▶ https://api.domainkamu.com (Nginx → Uvicorn :8000) ──▶ yt-dlp / FFmpeg
```

### 1. Backend di VPS (Ubuntu 22.04/24.04)

Siapkan VPS (disarankan ≥ 2 vCPU, 2 GB RAM, disk 20 GB+) dan arahkan record DNS `A` untuk `api.domainkamu.com` ke IP VPS.

```bash
# 1) Paket sistem (FFmpeg + Nginx + Python)
sudo apt update && sudo apt install -y python3-venv python3-pip ffmpeg nginx git

# 2) User khusus, ambil kode, buat venv, isi konfigurasi
sudo adduser --disabled-password --gecos "" unduhin
sudo -iu unduhin
git clone https://github.com/Irsyadrifth/Unduhin.git ~/app
cd ~/app/backend
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements.txt
cp .env.example .env
nano .env
exit
```

Isi yang perlu diubah di `.env`:

```env
FRONTEND_ORIGINS=https://nama-proyek.vercel.app,http://localhost:3000
TRUST_PROXY=true
```

```bash
# 3) Jalankan sebagai service systemd (satu worker)
sudo cp /home/unduhin/app/deploy/unduhin-backend.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now unduhin-backend
curl http://127.0.0.1:8000/api/health

# 4) Nginx reverse proxy + HTTPS
sudo cp /home/unduhin/app/deploy/nginx-unduhin.conf /etc/nginx/sites-available/unduhin
sudo nano /etc/nginx/sites-available/unduhin        # ganti server_name ke domainmu
sudo ln -s /etc/nginx/sites-available/unduhin /etc/nginx/sites-enabled/unduhin
sudo nginx -t && sudo systemctl reload nginx

sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d api.domainkamu.com

# 5) Firewall
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
```

Verifikasi: `curl https://api.domainkamu.com/api/health` harus mengembalikan `"status":"ok"` dengan `ffmpeg: true`, `ffprobe: true`, dan `yt_dlp` terisi.

File contoh tersedia di [`deploy/unduhin-backend.service`](deploy/unduhin-backend.service) dan [`deploy/nginx-unduhin.conf`](deploy/nginx-unduhin.conf). Nginx sudah diatur untuk upload sampai 110 MB (`client_max_body_size`), timeout 600 detik, streaming upload/download, serta menimpa `X-Forwarded-For` dengan IP asli klien — karena hanya Nginx yang bisa mencapai port 8000, `TRUST_PROXY=true` aman dan rate limit tidak bisa dipalsukan. Jangan buka port 8000 di firewall publik.

### 2. Frontend di Vercel

1. Buka [vercel.com/new](https://vercel.com/new) → import repo `Irsyadrifth/Unduhin`.
2. **Root Directory** → pilih `frontend` (framework terdeteksi otomatis: Next.js).
3. Tambahkan **Environment Variables** untuk Production & Preview, pilih salah satu mode:

   **Mode A — panggilan langsung ke backend (disarankan)**

   | Variable | Nilai |
   | --- | --- |
   | `NEXT_PUBLIC_API_BASE` | `https://api.domainkamu.com` |

   Browser memanggil API langsung ke VPS, sehingga upload 100 MB, unduhan 2 GB, dan proses panjang tidak melewati proxy Vercel, dan rate limit tetap dihitung per-IP pengguna. Backend harus mencantumkan origin Vercel di `FRONTEND_ORIGINS` (langkah 1).

   **Mode B — rewrite `/api/*` lewat Vercel**

   | Variable | Nilai |
   | --- | --- |
   | `BACKEND_URL` | `https://api.domainkamu.com` |

   Browser hanya berkomunikasi dengan domain Vercel (tanpa CORS). Namun seluruh trafik melewati proxy Vercel: paket Hobby punya batas ukuran body/durasi yang berisiko menggagalkan upload besar atau proses lama, dan backend melihat semua pengguna berasal dari IP proxy Vercel sehingga rate limit menjadi terbagi bersama. Untuk aplikasi ini Mode A lebih aman.

4. Klik **Deploy**, lalu buka `https://<nama-proyek>.vercel.app` — chip status harus menampilkan **SERVER ONLINE**.
5. Jika memakai Mode A, pastikan domain Vercel sudah tercantum di `FRONTEND_ORIGINS` pada `/home/unduhin/app/backend/.env`, lalu jalankan `sudo systemctl restart unduhin-backend`.

> `NEXT_PUBLIC_API_BASE` dan `BACKEND_URL` dibaca saat build. Setelah mengubah environment variable di Vercel, lakukan **Redeploy** agar berlaku.

### 3. Update berikutnya

```bash
# Backend (di VPS)
sudo -iu unduhin git -C /home/unduhin/app pull
sudo systemctl restart unduhin-backend

# Frontend: cukup git push ke GitHub → Vercel deploy otomatis
```

### Catatan produksi

- Jalankan Uvicorn dengan **satu worker** (sudah diatur di unit systemd). Jangan tambahkan `--workers`.
- Sisakan disk VPS yang cukup: satu tugas bisa menyimpan file hingga 2 GB (2 tugas paralel, plus file sementara saat proses), dan file dihapus otomatis setelah 30 menit.
- VPS datacenter kadang ditantang YouTube ("Sign in to confirm you're not a bot"). Perbarui yt-dlp secara berkala: `sudo -iu unduhin /home/unduhin/app/backend/.venv/bin/pip install -U yt-dlp && sudo systemctl restart unduhin-backend`.
- Log backend: `sudo journalctl -u unduhin-backend -f`.

---

## Troubleshooting

| Masalah | Solusi |
| --- | --- |
| Chip status menampilkan **SERVER OFFLINE** | Pastikan backend berjalan di port 8000, atau ubah `BACKEND_URL` lalu restart frontend. |
| `/api/health` mengembalikan `degraded` | FFmpeg/ffprobe tidak ditemukan. Install FFmpeg, pastikan ada di `PATH`, atau set `FFMPEG_BIN`/`FFPROBE_BIN` di `.env`. |
| Unduhan YouTube gagal / format berubah | yt-dlp sering perlu diperbarui: `.\.venv\Scripts\python.exe -m pip install -U yt-dlp`, lalu restart backend. |
| YouTube gagal dengan kode `BOT_CHECK` ("verifikasi anti-bot untuk server ini") | Video publik, tetapi IP server (cloud/datacenter seperti Railway atau VPS) ditantang YouTube. Jalankan backend di jaringan rumah + tunnel, atau set `YTDLP_PROXY` ke proxy residensial lalu restart/redeploy. |
| Media privat / butuh login tidak bisa diunduh | Memang di luar cakupan: UNDUHIN hanya memproses media publik non-DRM, tanpa login atau cookies. |
| `MEDIA_TOO_LONG` pada video panjang | Durasi melebihi `MAX_MEDIA_MINUTES` (default 180 = 3 jam). Naikkan nilainya di `backend/.env` atau **Variables** Railway service backend, lalu restart/redeploy. |
| `FILE_TOO_LARGE` atau `PROCESS_TIMEOUT` pada video panjang | Naikkan `MAX_DOWNLOAD_MB` (default 2048) atau pilih kualitas lebih rendah (480p/720p). Timeout unduh/FFmpeg sudah otomatis diperpanjang mengikuti durasi media. |
| Subtitle atau thumbnail tidak tersedia | Sumber tidak menyediakan subtitle/thumbnail publik untuk media tersebut (misalnya MP4 langsung). |
| `429 Terlalu banyak permintaan` | Tunggu sesuai `Retry-After` (hitungan per menit per IP). |
| File sudah tidak bisa diunduh ulang | Masa simpan 30 menit habis; file sudah dihapus otomatis. Proses ulang link/file. |
| `410 / file hilang setelah restart` | Status tugas hanya ada di memori; setelah restart, tugas lama dianggap kedaluwarsa. |
| Port 3000/8000 sudah dipakai | Hentikan proses lain di port tersebut, atau jalankan dengan port lain (sesuaikan `next.config.ts` / `BACKEND_URL`). |
| Error CORS saat memakai `NEXT_PUBLIC_API_BASE` | Tambahkan origin frontend ke `FRONTEND_ORIGINS` di `backend/.env`, lalu restart backend. |
