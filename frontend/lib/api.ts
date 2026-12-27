import type {
  DownloadPayload,
  HealthResponse,
  Job,
  JobCreateResponse,
  MediaInfo,
} from "./types";

export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "").replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  code: string;
  retryAfter: number | null;

  constructor(message: string, status = 0, code = "UNKNOWN_ERROR", retryAfter: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export function apiUrl(path: string | null | undefined): string {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

async function errorFromResponse(response: Response): Promise<ApiError> {
  let message = "Terjadi kesalahan pada server. Coba lagi sebentar.";
  let code = "HTTP_ERROR";
  try {
    const data = (await response.json()) as { detail?: unknown };
    const detail = data?.detail;
    if (typeof detail === "string") {
      message = detail;
    } else if (detail && typeof detail === "object") {
      const obj = detail as { message?: unknown; code?: unknown };
      if (typeof obj.message === "string") message = obj.message;
      if (typeof obj.code === "string") code = obj.code;
    }
  } catch {
    // keep the fallback message
  }
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get("Retry-After") ?? "");
    return new ApiError(message, response.status, "RATE_LIMITED", Number.isFinite(retryAfter) ? retryAfter : null);
  }
  return new ApiError(message, response.status, code);
}

function networkError(): ApiError {
  return new ApiError(
    "Tidak bisa terhubung ke server. Pastikan backend Unduhin sedang berjalan, lalu coba lagi.",
    0,
    "NETWORK_ERROR",
  );
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof DOMException && error.name === "AbortError") {
    return new ApiError("Permintaan dibatalkan.", 0, "ABORTED");
  }
  return new ApiError(
    error instanceof Error ? error.message : "Terjadi kesalahan yang tidak terduga.",
    0,
    "UNKNOWN_ERROR",
  );
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch (error) {
    throw error instanceof DOMException && error.name === "AbortError" ? toApiError(error) : networkError();
  }
  if (!response.ok) throw await errorFromResponse(response);
  return (await response.json()) as T;
}

export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiFetch<HealthResponse>("/api/health", { signal, cache: "no-store" });
}

export function getMediaInfo(url: string, signal?: AbortSignal): Promise<MediaInfo> {
  return apiFetch<MediaInfo>("/api/info", {
    method: "POST",
    body: JSON.stringify({ url }),
    signal,
  });
}

export function startDownload(payload: DownloadPayload): Promise<JobCreateResponse> {
  return apiFetch<JobCreateResponse>("/api/download", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function startThumbnail(url: string): Promise<JobCreateResponse> {
  return apiFetch<JobCreateResponse>("/api/extract/thumbnail", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}

export function startSubtitle(url: string, lang: string, auto: boolean): Promise<JobCreateResponse> {
  return apiFetch<JobCreateResponse>("/api/extract/subtitle", {
    method: "POST",
    body: JSON.stringify({ url, lang, auto }),
  });
}

export function getJob(jobId: string): Promise<Job> {
  return apiFetch<Job>(`/api/jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" });
}

/**
 * Upload a local file with progress events (fetch cannot report upload progress).
 */
export function uploadFormWithProgress<T>(
  path: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", apiUrl(path));
    xhr.responseType = "text";
    xhr.setRequestHeader("Accept", "application/json");

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onerror = () => reject(networkError());
    xhr.onabort = () => reject(new ApiError("Unggahan dibatalkan.", 0, "ABORTED"));
    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        parsed = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && parsed) {
        onProgress?.(100);
        resolve(parsed as T);
        return;
      }
      let message = "Terjadi kesalahan saat mengunggah file.";
      let code = "UPLOAD_FAILED";
      let retryAfter: number | null = null;
      const detail = (parsed as { detail?: unknown } | null)?.detail;
      if (typeof detail === "string") {
        message = detail;
      } else if (detail && typeof detail === "object") {
        const obj = detail as { message?: unknown; code?: unknown; retry_after?: unknown };
        if (typeof obj.message === "string") message = obj.message;
        if (typeof obj.code === "string") code = obj.code;
        if (typeof obj.retry_after === "number") retryAfter = obj.retry_after;
      }
      reject(new ApiError(message, xhr.status, code, retryAfter));
    };
    xhr.send(formData);
  });
}

export function triggerBrowserDownload(downloadUrl: string | null | undefined): void {
  if (!downloadUrl || typeof document === "undefined") return;
  const anchor = document.createElement("a");
  anchor.href = apiUrl(downloadUrl);
  anchor.download = "";
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => anchor.remove(), 1000);
}

export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Poll a job until it completes, fails or expires. Returns ``null`` when the
 * caller cancelled in the meantime. Tolerates up to two transient network errors.
 */
export async function pollJobUntilDone(
  jobId: string,
  onUpdate: (job: Job) => void,
  isCancelled: () => boolean,
  intervalMs = 650,
): Promise<Job | null> {
  let networkFailures = 0;
  for (;;) {
    if (isCancelled()) return null;
    let current: Job;
    try {
      current = await getJob(jobId);
      networkFailures = 0;
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.status === 0 && networkFailures < 2) {
        networkFailures += 1;
        await wait(900);
        continue;
      }
      throw apiError;
    }
    if (isCancelled()) return null;
    onUpdate(current);
    if (current.status === "completed" || current.status === "failed" || current.status === "expired") {
      return current;
    }
    await wait(intervalMs);
  }
}
