export type DownloadMode = "video" | "audio" | "gif";

export type VideoQuality = 360 | 480 | 720 | 1080;
export type AudioFormat = "mp3" | "wav" | "m4a";
export type AudioBitrate = 128 | 192 | 320;
export type GifFps = 10 | 15 | 20;
export type GifWidth = 320 | 480 | 640;
export type ConvertTarget = "mp3" | "mp4" | "gif" | "png";
export type LocalAudioBitrate = 128 | 192 | 320;

export interface SubtitleTrack {
  code: string;
  label: string;
  auto: boolean;
}

export interface MediaLimits {
  max_full_seconds: number;
  max_clip_seconds: number;
  max_gif_seconds: number;
  max_upload_bytes: number;
}

export interface MediaInfo {
  url: string;
  webpage_url: string;
  title: string;
  uploader: string | null;
  thumbnail: string | null;
  duration: number | null;
  platform: string;
  platform_key: string;
  view_count: number | null;
  like_count: number | null;
  upload_date: string | null;
  subtitles: SubtitleTrack[];
  available_heights: number[];
  max_height: number | null;
  limits: MediaLimits;
}

export type JobKind = "download" | "convert" | "trim" | "thumbnail" | "subtitle";
export type JobStatus = "queued" | "processing" | "completed" | "failed" | "expired";

export interface Job {
  id: string;
  kind: JobKind;
  status: JobStatus;
  progress: number;
  stage: string;
  title: string | null;
  filename: string | null;
  format: string | null;
  size: number | null;
  duration: number | null;
  error: string | null;
  error_code: string | null;
  created_at: string;
  updated_at: string;
  expires_at: string | null;
  download_url: string | null;
}

export interface JobCreateResponse {
  job_id: string;
  status: string;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  version: string;
  tools: {
    ffmpeg: boolean;
    ffprobe: boolean;
    yt_dlp: string | null;
  };
  limits: {
    max_upload_bytes: number;
    max_media_seconds: number;
    max_clip_seconds: number;
    max_source_seconds: number;
    max_gif_seconds: number;
    file_ttl_minutes: number;
  };
  active_jobs: number;
  max_concurrent_jobs: number;
}

export type HistoryKind = JobKind;

export interface HistoryItem {
  id: string;
  kind: HistoryKind;
  title: string;
  format: string;
  quality: string | null;
  size: number | null;
  duration: number | null;
  sourceUrl: string | null;
  platform: string | null;
  jobId: string;
  downloadUrl: string | null;
  createdAt: string;
  expiresAt: string | null;
  status: "completed";
}

export interface DownloadPayload {
  url: string;
  mode: DownloadMode;
  video_quality?: VideoQuality;
  audio_format?: AudioFormat;
  audio_bitrate?: AudioBitrate;
  gif_fps?: GifFps;
  gif_width?: GifWidth;
  trim_start?: number;
  trim_end?: number;
}
