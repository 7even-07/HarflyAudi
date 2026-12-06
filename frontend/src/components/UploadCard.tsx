"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { FileAudio, Loader2, Sparkles, UploadCloud, X } from "lucide-react";
import { toast } from "sonner";

import { Button, Card, Switch } from "@/components/ui/primitives";
import { fetchLanguages, uploadAudioJob } from "@/lib/api";
import {
  DEFAULT_JA_PROMPT,
  FALLBACK_TARGET_LANGUAGES,
  SOURCE_LANGUAGES,
  TRANSLATION_MODES,
  WHISPER_MODELS,
} from "@/lib/languages";
import type { LanguageOption } from "@/lib/types";
import {
  ALLOWED_EXTENSIONS,
  cn,
  formatFileSize,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MB,
} from "@/lib/utils";

export function UploadCard() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [languages, setLanguages] = useState<LanguageOption[]>(FALLBACK_TARGET_LANGUAGES);
  const [sourceLang, setSourceLang] = useState("ja");
  const [targetLang, setTargetLang] = useState("en");
  const [whisperModel, setWhisperModel] = useState("small");
  const [translationMode, setTranslationMode] = useState<"fast" | "context_llm">("fast");
  const [includeRomaji, setIncludeRomaji] = useState(true);
  const [enhanceAudio, setEnhanceAudio] = useState(true);
  const [initialPrompt, setInitialPrompt] = useState(DEFAULT_JA_PROMPT);
  const [sceneDescription, setSceneDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchLanguages()
      .then((list) => {
        if (list.length > 0) setLanguages(list);
      })
      .catch(() => {
        // Use fallback list if backend is temporarily unreachable
      });
  }, []);

  const validateAndSelectFile = (candidate: File | undefined) => {
    if (!candidate) return;
    const ext = "." + (candidate.name.split(".").pop()?.toLowerCase() || "");
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      toast.error(
        `Unsupported file type (${ext}). Accepted formats: ${ALLOWED_EXTENSIONS.join(", ")}`
      );
      return;
    }
    if (candidate.size === 0) {
      toast.error("Selected file is empty.");
      return;
    }
    if (candidate.size > MAX_UPLOAD_BYTES) {
      toast.error(`File is too large (${formatFileSize(candidate.size)}). Max is ${MAX_UPLOAD_MB} MB.`);
      return;
    }
    setFile(candidate);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    validateAndSelectFile(e.dataTransfer.files?.[0]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      toast.error("Please select an audio or video file first.");
      return;
    }
    setSubmitting(true);
    try {
      const { job_id } = await uploadAudioJob({
        file,
        targetLang,
        sourceLang,
        whisperModel,
        includeRomaji,
        initialPrompt,
        sceneDescription,
        translationMode,
        enhanceAudio,
      });
      toast.success("Upload complete! Processing started.");
      router.push(`/jobs/${job_id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed.");
      setSubmitting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full max-w-2xl"
    >
      <Card className="p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Dropzone */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload audio or video file"
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={cn(
              "relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-primary",
              dragging
                ? "border-primary bg-primary/10 scale-[1.01]"
                : "border-border hover:border-primary/60 hover:bg-muted/40"
            )}
          >
            <input
              ref={inputRef}
              type="file"
              accept={ALLOWED_EXTENSIONS.join(",")}
              className="hidden"
              onChange={(e) => validateAndSelectFile(e.target.files?.[0])}
            />

            {file ? (
              <div className="flex w-full items-center justify-between gap-3 rounded-xl bg-muted/70 px-4 py-3 text-left">
                <div className="flex items-center gap-3 min-w-0">
                  <FileAudio className="h-8 w-8 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{file.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatFileSize(file.size)}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remove selected file"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFile(null);
                    if (inputRef.current) inputRef.current.value = "";
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <>
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <UploadCloud className="h-6 w-6" />
                </div>
                <p className="text-sm font-medium">
                  Drag &amp; drop your audio or video file here, or{" "}
                  <span className="text-primary underline underline-offset-4">browse</span>
                </p>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Supports MP3, WAV, M4A, OGG, FLAC, MP4 &bull; Max {MAX_UPLOAD_MB} MB
                </p>
              </>
            )}
          </div>

          {/* Inline Language, Model & Translation Mode Selectors */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="source-lang" className="block text-xs font-medium text-muted-foreground">
                Source Language
              </label>
              <select
                id="source-lang"
                value={sourceLang}
                onChange={(e) => setSourceLang(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary"
              >
                {SOURCE_LANGUAGES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="target-lang" className="block text-xs font-medium text-muted-foreground">
                Translate To
              </label>
              <select
                id="target-lang"
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary"
              >
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name} ({lang.native_name})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="whisper-model" className="block text-xs font-medium text-muted-foreground">
                Whisper Model
              </label>
              <select
                id="whisper-model"
                value={whisperModel}
                onChange={(e) => setWhisperModel(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary"
              >
                {WHISPER_MODELS.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="translation-mode" className="block text-xs font-medium text-muted-foreground">
                Translation Mode
              </label>
              <select
                id="translation-mode"
                value={translationMode}
                onChange={(e) => setTranslationMode(e.target.value as "fast" | "context_llm")}
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary"
              >
                {TRANSLATION_MODES.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Optional Scene Description & Japanese Whisper Prompt */}
          <div className="grid grid-cols-1 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="scene-description" className="block text-xs font-medium text-muted-foreground">
                Scene Description <span className="opacity-70">(optional, used by Context LLM)</span>
              </label>
              <input
                id="scene-description"
                type="text"
                value={sceneDescription}
                onChange={(e) => setSceneDescription(e.target.value)}
                placeholder="e.g. Intimate whispered ASMR roleplay between two speakers..."
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="initial-prompt" className="block text-xs font-medium text-muted-foreground">
                Whisper Initial Prompt <span className="opacity-70">(optional Japanese hint)</span>
              </label>
              <input
                id="initial-prompt"
                type="text"
                value={initialPrompt}
                onChange={(e) => setInitialPrompt(e.target.value)}
                className="font-jp h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary"
              />
            </div>
          </div>

          {/* Romaji & Audio Enhance Toggles + Submit */}
          <div className="flex flex-col gap-4 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-5">
              <label
                htmlFor="include-romaji"
                className="flex items-center gap-2.5 cursor-pointer select-none"
              >
                <Switch
                  id="include-romaji"
                  checked={includeRomaji}
                  onCheckedChange={setIncludeRomaji}
                  aria-label="Generate romaji layer"
                />
                <div>
                  <span className="text-sm font-medium">Romaji</span>
                </div>
              </label>

              <label
                htmlFor="enhance-audio"
                className="flex items-center gap-2.5 cursor-pointer select-none"
                title="Applies ffmpeg highpass + loudnorm for quiet whispered audio"
              >
                <Switch
                  id="enhance-audio"
                  checked={enhanceAudio}
                  onCheckedChange={setEnhanceAudio}
                  aria-label="Enhance quiet whispered audio"
                />
                <div>
                  <span className="text-sm font-medium">Boost Whispers</span>
                </div>
              </label>
            </div>

            <Button
              type="submit"
              size="lg"
              disabled={!file || submitting}
              className="w-full sm:w-auto"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Transcribe &amp; Translate
                </>
              )}
            </Button>
          </div>
        </form>
      </Card>
    </motion.div>
  );
}
