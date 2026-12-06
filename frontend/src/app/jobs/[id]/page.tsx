"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, FileAudio } from "lucide-react";
import { toast } from "sonner";

import { ProgressTracker } from "@/components/ProgressTracker";
import {
  TranscriptControls,
  type TranscriptControlState,
} from "@/components/TranscriptControls";
import { TranscriptViewer, type TranscriptViewMode } from "@/components/TranscriptViewer";
import { type SeekRequest, WaveformPlayer } from "@/components/WaveformPlayer";
import { Badge, Card, Skeleton } from "@/components/ui/primitives";
import {
  fetchJob,
  getJobAudioUrl,
  getJobEventsUrl,
  retryJob,
} from "@/lib/api";
import type { JobDetail, JobStatus, TranscriptSegment } from "@/lib/types";
import { formatTimestamp } from "@/lib/utils";

function JobDetailContent() {
  const params = useParams<{ id: string }>();
  const jobId = params.id;

  const [job, setJob] = useState<JobDetail | null>(null);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [status, setStatus] = useState<JobStatus>("queued");
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  const [currentTime, setCurrentTime] = useState(0);
  const [seekRequest, setSeekRequest] = useState<SeekRequest | null>(null);
  const [sseKey, setSseKey] = useState(0);
  const [viewMode, setViewMode] = useState<TranscriptViewMode>("all");

  const [controls, setControls] = useState<TranscriptControlState>({
    showOriginal: true,
    showRomaji: true,
    showTranslation: true,
    fontSize: 18,
    searchQuery: "",
    blurExplicit: false,
  });

  const loadInitialJob = useCallback(async () => {
    try {
      const data = await fetchJob(jobId);
      setJob(data);
      setSegments(data.segments || []);
      setStatus(data.status);
      setProgress(data.progress);
      setErrorMessage(data.error_message);
      setControls((prev) => ({ ...prev, showRomaji: data.include_romaji }));
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load job.");
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    loadInitialJob();
  }, [loadInitialJob]);

  useEffect(() => {
    if (!job || job.status === "done" || job.status === "failed") return;

    const es = new EventSource(getJobEventsUrl(jobId));

    es.addEventListener("progress", (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data);
        setStatus(data.status);
        setProgress(data.progress);
      } catch {
        // ignore malformed event
      }
    });

    es.addEventListener("segment", (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data);
        const seg: TranscriptSegment = data.segment;
        setSegments((prev) => {
          if (prev.some((s) => s.segment_index === seg.segment_index)) {
            return prev;
          }
          return [...prev, seg].sort((a, b) => a.segment_index - b.segment_index);
        });
      } catch {
        // ignore malformed event
      }
    });

    es.addEventListener("done", (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data);
        setStatus("done");
        setProgress(100);
        setJob((prev) =>
          prev
            ? {
                ...prev,
                status: "done",
                progress: 100,
                duration_seconds: data.duration_seconds ?? prev.duration_seconds,
                detected_lang: data.detected_lang ?? prev.detected_lang,
              }
            : prev
        );
      } catch {
        setStatus("done");
        setProgress(100);
      }
      es.close();
    });

    es.addEventListener("error", (e) => {
      const msgEvent = e as MessageEvent;
      if (msgEvent?.data) {
        try {
          const data = JSON.parse(msgEvent.data);
          setStatus("failed");
          setErrorMessage(data.error_message || "Worker processing failed.");
          toast.error(data.error_message || "Worker processing failed.");
          es.close();
        } catch {
          // ignore
        }
      }
    });

    return () => {
      es.close();
    };
  }, [job?.id, job?.status, jobId, sseKey]);

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await retryJob(jobId);
      setSegments([]);
      setStatus("queued");
      setProgress(0);
      setErrorMessage(null);
      setJob((prev) => (prev ? { ...prev, status: "queued", progress: 0 } : prev));
      setSseKey((k) => k + 1);
      toast.success("Job re-queued.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to retry job.");
    } finally {
      setRetrying(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (loadError || !job) {
    return (
      <Card className="p-8 text-center space-y-3">
        <p className="text-base font-semibold text-destructive">
          {loadError || "Transcript job not found."}
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-primary underline underline-offset-4"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to upload
        </Link>
      </Card>
    );
  }

  const isProcessing = status !== "done" && status !== "failed";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/history"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border hover:bg-muted transition-colors"
            aria-label="Back to history"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileAudio className="h-4 w-4 shrink-0 text-primary" />
              <h1 className="truncate text-lg font-semibold sm:text-xl">
                {job.filename}
              </h1>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="outline">
                {job.detected_lang || job.source_lang} &rarr; {job.target_lang}
              </Badge>
              <Badge variant="outline">Whisper: {job.whisper_model}</Badge>
              {job.duration_seconds != null && (
                <span className="font-mono">{formatTimestamp(job.duration_seconds)}</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Live Progress */}
      <ProgressTracker
        status={status}
        progress={progress}
        errorMessage={errorMessage}
        onRetry={handleRetry}
        retrying={retrying}
      />

      {/* Waveform Audio Player */}
      <WaveformPlayer
        audioUrl={getJobAudioUrl(jobId)}
        seekRequest={seekRequest}
        onTimeUpdate={setCurrentTime}
      />

      {/* Controls + Exports */}
      <TranscriptControls
        jobId={jobId}
        segments={segments}
        hasRomaji={job.include_romaji}
        isReadyForExport={segments.length > 0}
        state={controls}
        onChange={setControls}
      />

      {/* Display Mode Selector Card */}
      <Card className="p-2">
        <div
          role="tablist"
          aria-label="Transcript display mode"
          className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
        >
          {(
            [
              {
                id: "translation",
                label: `Translation (${job.target_lang.toUpperCase()})`,
              },
              {
                id: "romaji",
                label: "Romaji / Romanized",
              },
              {
                id: "original",
                label: `Source (${(job.detected_lang || job.source_lang).toUpperCase()})`,
              },
              {
                id: "all",
                label: "All 3 Layers",
              },
            ] as const
          ).map((tab) => {
            const selected = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setViewMode(tab.id)}
                className={`rounded-xl px-3 py-2 text-xs sm:text-sm font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-primary ${
                  selected
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Subtitle-style Transcript Reader */}
      <TranscriptViewer
        segments={segments}
        currentTime={currentTime}
        isProcessing={isProcessing}
        controls={controls}
        viewMode={viewMode}
        onSeek={(time) => setSeekRequest({ time, nonce: Date.now() })}
      />
    </div>
  );
}

export default function JobDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      }
    >
      <JobDetailContent />
    </Suspense>
  );
}
