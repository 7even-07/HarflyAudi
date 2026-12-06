import type { ExportFormat, JobDetail, JobSummary, LanguageOption } from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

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
  const res = await fetch(`${API_BASE}/languages`, { cache: "no-store" });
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

  const res = await fetch(`${API_BASE}/jobs`, {
    method: "POST",
    body: form,
  });
  return handleResponse<{ job_id: string; status: string }>(res);
}

export async function fetchJobs(): Promise<JobSummary[]> {
  const res = await fetch(`${API_BASE}/jobs`, { cache: "no-store" });
  return handleResponse<JobSummary[]>(res);
}

export async function fetchJob(jobId: string): Promise<JobDetail> {
  const res = await fetch(`${API_BASE}/jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" });
  return handleResponse<JobDetail>(res);
}

export async function retryJob(jobId: string): Promise<{ job_id: string; status: string }> {
  const res = await fetch(`${API_BASE}/jobs/${encodeURIComponent(jobId)}/retry`, {
    method: "POST",
  });
  return handleResponse<{ job_id: string; status: string }>(res);
}

export async function deleteJob(jobId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/jobs/${encodeURIComponent(jobId)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new Error(`Failed to delete job (${res.status})`);
  }
}

export function getJobEventsUrl(jobId: string): string {
  return `${API_BASE}/jobs/${encodeURIComponent(jobId)}/events`;
}

export function getJobAudioUrl(jobId: string): string {
  return `${API_BASE}/jobs/${encodeURIComponent(jobId)}/audio`;
}

export function getJobExportUrl(jobId: string, format: ExportFormat): string {
  return `${API_BASE}/jobs/${encodeURIComponent(jobId)}/export?format=${format}`;
}
