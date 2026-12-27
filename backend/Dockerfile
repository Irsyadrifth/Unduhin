# Image Docker untuk backend Unduhin (FastAPI + yt-dlp + FFmpeg).
#
# Dipakai Railway (Root Directory: backend) atau Docker lokal:
#   docker build -t unduhin-backend .
#   docker run --rm -p 8000:8000 -e FRONTEND_ORIGINS=http://localhost:3000 unduhin-backend
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# FFmpeg/ffprobe untuk konversi & trim, ca-certificates untuk HTTPS yt-dlp.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# Jalankan sebagai user non-root; file sementara di /app/tmp.
RUN useradd --create-home --uid 10001 unduhin \
    && mkdir -p /app/tmp/jobs \
    && chown -R unduhin:unduhin /app
USER unduhin

ENV UNDUHIN_TMP_DIR=/app/tmp
EXPOSE 8000

# Railway menyuntikkan PORT; fallback 8000 untuk lokal.
# Satu worker saja: status tugas disimpan di memori proses.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
