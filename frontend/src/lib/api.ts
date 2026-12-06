import type { ExportFormat, JobDetail, JobSummary, LanguageOption } from "./types";

const DEFAULT_API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";
const STORAGE_KEY = "harfly_api_base";

export function normalizeApiBase(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return DEFAULT_API_BASE;
  return trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`;
}

export function getApiBase(): string {
  if (typeof window === "undefined") return DEFAULT_API_BASE;
  const saved = localStorage.getItem(STORAGE_KEY);
  return saved ? normalizeApiBase(saved) : DEFAULT_API_BASE;
}

export function setApiBase(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    localStorage.removeItem(STORAGE_KEY);
    return DEFAULT_API_BASE;
  }
  const normalized = normalizeApiBase(trimmed);
  localStorage.setItem(STORAGE_KEY, normalized);
  return normalized;
}

export function isCustomApiBase(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(localStorage.getItem(STORAGE_KEY));
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) {
        message = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // ignore json parse errors
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export async function fetchLanguages(): Promise<LanguageOption[]> {
  const res = await fetch(`${getApiBase()}/languages`, { cache: "no-store" });
  return handleResponse<LanguageOption[]>(res);
}

export async function uploadAudioJob(params: {
  file: File;
  targetLang: string;
  sourceLang: string;
  whisperModel: string;
  includeRomaji: boolean;
  initialPrompt?: string;
  sceneDescription?: string;
  translationMode?: "fast" | "context_llm";
  enhanceAudio?: boolean;
}): Promise<{ job_id: string; status: string }> {
  const form = new FormData();
  form.append("file", params.file);
  form.append("target_lang", params.targetLang);
  form.append("source_lang", params.sourceLang);
  form.append("whisper_model", params.whisperModel);
  form.append("include_romaji", String(params.includeRomaji));
  if (params.initialPrompt !== undefined) {
    form.append("initial_prompt", params.initialPrompt);
  }
  if (params.sceneDescription !== undefined) {
    form.append("scene_description", params.sceneDescription);
  }
  if (params.translationMode) {
    form.append("translation_mode", params.translationMode);
  }
  if (params.enhanceAudio !== undefined) {
    form.append("enhance_audio", String(params.enhanceAudio));
  }

  const res = await fetch(`${getApiBase()}/jobs`, {
    method: "POST",
    body: form,
  });
  return handleResponse<{ job_id: string; status: string }>(res);
}

export async function fetchJobs(): Promise<JobSummary[]> {
  const res = await fetch(`${getApiBase()}/jobs`, { cache: "no-store" });
  return handleResponse<JobSummary[]>(res);
}

export async function fetchJob(jobId: string): Promise<JobDetail> {
  const res = await fetch(`${getApiBase()}/jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" });
  return handleResponse<JobDetail>(res);
}

export async function retryJob(jobId: string): Promise<{ job_id: string; status: string }> {
  const res = await fetch(`${getApiBase()}/jobs/${encodeURIComponent(jobId)}/retry`, {
    method: "POST",
  });
  return handleResponse<{ job_id: string; status: string }>(res);
}

export async function deleteJob(jobId: string): Promise<void> {
  const res = await fetch(`${getApiBase()}/jobs/${encodeURIComponent(jobId)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new Error(`Failed to delete job (${res.status})`);
  }
}

export function getJobEventsUrl(jobId: string): string {
  return `${getApiBase()}/jobs/${encodeURIComponent(jobId)}/events`;
}

export function getJobAudioUrl(jobId: string): string {
  return `${getApiBase()}/jobs/${encodeURIComponent(jobId)}/audio`;
}

export function getJobExportUrl(jobId: string, format: ExportFormat): string {
  return `${getApiBase()}/jobs/${encodeURIComponent(jobId)}/export?format=${format}`;
}
