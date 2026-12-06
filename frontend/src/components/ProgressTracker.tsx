"use client";

import { motion } from "framer-motion";
import { AlertCircle, CheckCircle2, Loader2, RotateCcw } from "lucide-react";

import { Badge, Button, Card } from "@/components/ui/primitives";
import type { JobStatus } from "@/lib/types";

const STAGE_LABELS: Record<JobStatus, string> = {
  queued: "Queued — waiting for worker",
  transcribing: "Transcribing speech (VAD + Whisper)",
  romanizing: "Generating Romaji",
  translating: "Translating locally",
  done: "Completed",
  failed: "Processing failed",
};

export function ProgressTracker({
  status,
  progress,
  errorMessage,
  onRetry,
  retrying,
}: {
  status: JobStatus;
  progress: number;
  errorMessage?: string | null;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  const isDone = status === "done";
  const isFailed = status === "failed";

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {isDone ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
          ) : isFailed ? (
            <AlertCircle className="h-5 w-5 text-destructive" />
          ) : (
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          )}
          <div>
            <p className="text-sm font-medium">{STAGE_LABELS[status] || status}</p>
            {isFailed && errorMessage && (
              <p className="mt-0.5 text-xs text-destructive">{errorMessage}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge
            variant={
              isDone ? "success" : isFailed ? "destructive" : "default"
            }
          >
            {progress}%
          </Badge>
          {isFailed && onRetry && (
            <Button
              size="sm"
              variant="outline"
              onClick={onRetry}
              disabled={retrying}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {retrying ? "Retrying..." : "Retry"}
            </Button>
          )}
        </div>
      </div>

      <div
        className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Transcription progress"
      >
        <motion.div
          className={
            isFailed
              ? "h-full bg-destructive"
              : isDone
              ? "h-full bg-emerald-500"
              : "h-full bg-primary"
          }
          initial={{ width: 0 }}
          animate={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          transition={{ duration: 0.3, ease: "easeOut" }}
        />
      </div>
    </Card>
  );
}
