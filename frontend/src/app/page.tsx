import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { UploadCard } from "@/components/UploadCard";

export default function HomePage() {
  return (
    <div className="flex min-h-[calc(100vh-10rem)] flex-col items-center justify-center py-6">
      <div className="mb-8 max-w-2xl text-center space-y-3">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1 text-xs font-medium text-muted-foreground">
          <span>100% Local ML</span>
          <span>&bull;</span>
          <span>Whisper + Romaji + NLLB-200</span>
        </div>

        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Japanese Audio to{" "}
          <span className="text-primary">Three-Layer Transcript</span>
        </h1>

        <p className="text-sm text-muted-foreground sm:text-base">
          Upload audio or video and get a timestamped, line-by-line transcript with
          original Japanese script, Hepburn romaji, and unfiltered translation in your
          chosen language.
        </p>
      </div>

      <UploadCard />

      <div className="mt-6">
        <Link
          href="/history"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <span>View past transcripts</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
