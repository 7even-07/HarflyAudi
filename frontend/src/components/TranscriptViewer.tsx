"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { motion } from "framer-motion";

import type { TranscriptControlState } from "@/components/TranscriptControls";
import { Card, Skeleton } from "@/components/ui/primitives";
import type { TranscriptSegment } from "@/lib/types";
import { cn, EXPLICIT_WORD_PATTERN, formatTimestamp } from "@/lib/utils";

export type TranscriptViewMode = "all" | "translation" | "romaji" | "original";

function renderWithOptionalBlur(text: string, blurExplicit: boolean): React.ReactNode {
  if (!blurExplicit || !text) return text;
  const parts = text.split(EXPLICIT_WORD_PATTERN);
  return parts.map((part, idx) => {
    if (EXPLICIT_WORD_PATTERN.test(part)) {
      EXPLICIT_WORD_PATTERN.lastIndex = 0;
      return (
        <span
          key={idx}
          className="blur-sm hover:blur-none transition-all rounded px-0.5"
          title="Hover to reveal"
        >
          {part}
        </span>
      );
    }
    EXPLICIT_WORD_PATTERN.lastIndex = 0;
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function TranscriptViewer({
  segments,
  currentTime,
  isProcessing,
  controls,
  viewMode = "all",
  onSeek,
}: {
  segments: TranscriptSegment[];
  currentTime: number;
  isProcessing: boolean;
  controls: TranscriptControlState;
  viewMode?: TranscriptViewMode;
  onSeek: (seconds: number) => void;
}) {
  const activeRowRef = useRef<HTMLButtonElement | null>(null);
  const activeInlineRef = useRef<HTMLSpanElement | null>(null);

  const filtered = useMemo(() => {
    const q = controls.searchQuery.trim().toLowerCase();
    if (!q) return segments;
    return segments.filter(
      (s) =>
        s.original_text.toLowerCase().includes(q) ||
        s.romaji_text.toLowerCase().includes(q) ||
        s.translated_text.toLowerCase().includes(q)
    );
  }, [segments, controls.searchQuery]);

  const activeIndex = useMemo(() => {
    let best = -1;
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      if (currentTime >= s.start_time) {
        const nextStart = i + 1 < segments.length ? segments[i + 1].start_time : s.end_time + 2.0;
        if (currentTime <= Math.max(s.end_time + 0.5, nextStart)) {
          best = s.segment_index;
        }
      }
    }
    return best;
  }, [segments, currentTime]);

  useEffect(() => {
    const target = viewMode === "all" ? activeRowRef.current : activeInlineRef.current;
    if (activeIndex >= 0 && target) {
      target.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [activeIndex, viewMode]);

  if (segments.length === 0 && isProcessing) {
    return (
      <Card className="p-6 space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ))}
      </Card>
    );
  }

  if (segments.length === 0) {
    return (
      <Card className="p-10 text-center text-sm text-muted-foreground">
        No transcript segments found for this audio.
      </Card>
    );
  }

  if (filtered.length === 0) {
    return (
      <Card className="p-10 text-center text-sm text-muted-foreground">
        No segments match &ldquo;{controls.searchQuery}&rdquo;.
      </Card>
    );
  }

  if (viewMode !== "all") {
    const paragraphs: TranscriptSegment[][] = [];
    for (let i = 0; i < filtered.length; i += 4) {
      paragraphs.push(filtered.slice(i, i + 4));
    }

    const pickText = (seg: TranscriptSegment) => {
      if (viewMode === "translation") return seg.translated_text || seg.original_text;
      if (viewMode === "romaji") return seg.romaji_text || seg.original_text;
      return seg.original_text;
    };

    return (
      <Card className="p-6 sm:p-8 space-y-5">
        {paragraphs.map((group, pIdx) => (
          <p
            key={pIdx}
            className={cn(
              "leading-loose break-words",
              viewMode === "original" && "font-jp"
            )}
            style={{ fontSize: `${controls.fontSize}px` }}
          >
            {group.map((seg) => {
              const isActive = seg.segment_index === activeIndex;
              const isLowConfidence = seg.confidence != null && seg.confidence < 0.45;
              const text = pickText(seg);
              return (
                <React.Fragment key={seg.segment_index}>
                  <span
                    ref={isActive ? activeInlineRef : undefined}
                    onClick={() => onSeek(seg.start_time)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSeek(seg.start_time);
                      }
                    }}
                    className={cn(
                      "inline cursor-pointer rounded-md px-1 py-0.5 transition-colors",
                      isActive
                        ? "bg-primary/25 text-foreground ring-1 ring-primary/50"
                        : isLowConfidence
                        ? "text-muted-foreground hover:bg-muted/70"
                        : "hover:bg-muted/70"
                    )}
                  >
                    <span className="font-mono text-xs text-muted-foreground mr-1">
                      ({formatTimestamp(seg.start_time)})
                    </span>
                    {renderWithOptionalBlur(text, controls.blurExplicit)}
                  </span>{" "}
                </React.Fragment>
              );
            })}
          </p>
        ))}
      </Card>
    );
  }

  return (
    <div className="space-y-2.5" role="list" aria-label="Transcript segments">
      {filtered.map((seg) => {
        const isActive = seg.segment_index === activeIndex;
        const isLowConfidence = seg.confidence != null && seg.confidence < 0.45;
        return (
          <motion.button
            key={seg.segment_index}
            ref={isActive ? activeRowRef : undefined}
            type="button"
            role="listitem"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => onSeek(seg.start_time)}
            className={cn(
              "w-full text-left rounded-2xl border p-4 sm:p-5 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-primary",
              isActive
                ? "border-primary bg-primary/10 shadow-sm"
                : isLowConfidence
                ? "border-dashed border-border/70 bg-card/60 opacity-65 hover:opacity-95 hover:border-primary/40"
                : "border-border bg-card hover:border-primary/40 hover:bg-muted/40"
            )}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-5">
              <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-start">
                <span
                  className={cn(
                    "shrink-0 rounded-lg px-2 py-0.5 font-mono text-xs font-medium w-fit",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  {formatTimestamp(seg.start_time)}
                </span>
                {isLowConfidence && (
                  <span
                    className="rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-500"
                    title={`Low transcription confidence (${Math.round((seg.confidence ?? 0) * 100)}%)`}
                  >
                    ? low conf
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                {controls.showOriginal && (
                  <p
                    className="font-jp font-medium leading-relaxed tracking-wide break-words"
                    style={{ fontSize: `${controls.fontSize}px` }}
                  >
                    {renderWithOptionalBlur(seg.original_text, controls.blurExplicit)}
                  </p>
                )}

                {controls.showRomaji && seg.romaji_text && (
                  <p
                    className="text-muted-foreground leading-relaxed break-words"
                    style={{ fontSize: `${Math.max(12, controls.fontSize - 5)}px` }}
                  >
                    {renderWithOptionalBlur(seg.romaji_text, controls.blurExplicit)}
                  </p>
                )}

                {controls.showTranslation && seg.translated_text && (
                  <p
                    className="text-foreground/90 leading-relaxed break-words"
                    style={{ fontSize: `${Math.max(14, controls.fontSize - 2)}px` }}
                  >
                    {renderWithOptionalBlur(seg.translated_text, controls.blurExplicit)}
                  </p>
                )}
              </div>
            </div>
          </motion.button>
        );
      })}
    </div>
  );
}
