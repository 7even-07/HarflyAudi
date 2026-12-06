"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, FileAudio, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Badge, Button, Card, Skeleton } from "@/components/ui/primitives";
import { deleteJob, fetchJobs } from "@/lib/api";
import type { JobStatus, JobSummary } from "@/lib/types";

function statusVariant(status: JobStatus) {
  if (status === "done") return "success";
  if (status === "failed") return "destructive";
  return "warning";
}

export default function HistoryPage() {
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    fetchJobs()
      .then(setJobs)
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : "Failed to load history.");
      })
      .finally(() => setLoading(false));
  }, []);

  const handleDelete = async (id: string, filename: string) => {
    setDeletingId(id);
    try {
      await deleteJob(id);
      setJobs((prev) => prev.filter((j) => j.id !== id));
      toast.success(`Deleted "${filename}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete job.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Transcript History</h1>
          <p className="text-sm text-muted-foreground">
            Open any past transcription or remove old jobs.
          </p>
        </div>
        <Link href="/">
          <Button>
            <Plus className="h-4 w-4" />
            New Upload
          </Button>
        </Link>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <Card className="p-12 text-center space-y-3">
          <p className="text-base font-medium">No transcriptions yet</p>
          <p className="text-sm text-muted-foreground">
            Upload a Japanese audio or video file to get started.
          </p>
          <div className="pt-2">
            <Link href="/">
              <Button>Upload Audio</Button>
            </Link>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <Card
              key={job.id}
              className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <FileAudio className="h-5 w-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/jobs/${job.id}`}
                      className="truncate text-sm font-semibold hover:underline"
                    >
                      {job.filename}
                    </Link>
                    <Badge variant={statusVariant(job.status)}>
                      {job.status} ({job.progress}%)
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {job.detected_lang || job.source_lang} &rarr; {job.target_lang} &bull;{" "}
                    Model: {job.whisper_model} &bull;{" "}
                    {new Date(job.created_at).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center">
                <Link href={`/jobs/${job.id}`}>
                  <Button size="sm" variant="outline">
                    Open
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={deletingId === job.id}
                  onClick={() => handleDelete(job.id, job.filename)}
                  aria-label={`Delete ${job.filename}`}
                  className="text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
