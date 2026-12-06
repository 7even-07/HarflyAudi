export type JobStatus =
  | "queued"
  | "transcribing"
  | "romanizing"
  | "translating"
  | "done"
  | "failed";

export interface TranscriptSegment {
  id?: number;
  segment_index: number;
  start_time: number;
  end_time: number;
  original_text: string;
  romaji_text: string;
  translated_text: string;
  avg_logprob?: number | null;
  no_speech_prob?: number | null;
  confidence?: number | null;
}

export interface JobSummary {
  id: string;
  filename: string;
  source_lang: string;
  target_lang: string;
  detected_lang: string | null;
  whisper_model: string;
  include_romaji: boolean;
  initial_prompt?: string | null;
  scene_description?: string | null;
  translation_mode?: "fast" | "context_llm";
  enhance_audio?: boolean;
  status: JobStatus;
  progress: number;
  duration_seconds: number | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobDetail extends JobSummary {
  segments: TranscriptSegment[];
}

export interface LanguageOption {
  code: string;
  name: string;
  native_name: string;
  nllb_code: string;
}

export type ExportFormat = "srt" | "vtt" | "txt" | "json";
