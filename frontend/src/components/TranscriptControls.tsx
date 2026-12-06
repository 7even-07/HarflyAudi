"use client";

import { Check, Copy, Download, EyeOff, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button, Card, Switch } from "@/components/ui/primitives";
import { getJobExportUrl } from "@/lib/api";
import type { ExportFormat, TranscriptSegment } from "@/lib/types";
import { formatTimestamp } from "@/lib/utils";

export interface TranscriptControlState {
  showOriginal: boolean;
  showRomaji: boolean;
  showTranslation: boolean;
  fontSize: number;
  searchQuery: string;
  blurExplicit: boolean;
}

export function TranscriptControls({
  jobId,
  segments,
  hasRomaji,
  isReadyForExport,
  state,
  onChange,
}: {
  jobId: string;
  segments: TranscriptSegment[];
  hasRomaji: boolean;
  isReadyForExport: boolean;
  state: TranscriptControlState;
  onChange: (next: TranscriptControlState) => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopyAll = async () => {
    if (segments.length === 0) return;
    const text = segments
      .map((s) => {
        const lines = [`[${formatTimestamp(s.start_time)} - ${formatTimestamp(s.end_time)}]`];
        if (state.showOriginal && s.original_text) lines.push(s.original_text);
        if (state.showRomaji && s.romaji_text) lines.push(s.romaji_text);
        if (state.showTranslation && s.translated_text) lines.push(s.translated_text);
        return lines.join("\n");
      })
      .join("\n\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Transcript copied to clipboard.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };

  const handleExport = (fmt: ExportFormat) => {
    window.open(getJobExportUrl(jobId, fmt), "_blank", "noopener,noreferrer");
  };

  return (
    <Card className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Layer Toggles */}
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <Switch
              checked={state.showOriginal}
              onCheckedChange={(v) => onChange({ ...state, showOriginal: v })}
              aria-label="Toggle Japanese layer"
            />
            <span>Original</span>
          </label>

          {hasRomaji && (
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <Switch
                checked={state.showRomaji}
                onCheckedChange={(v) => onChange({ ...state, showRomaji: v })}
                aria-label="Toggle Romaji layer"
              />
              <span>Romaji</span>
            </label>
          )}

          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <Switch
              checked={state.showTranslation}
              onCheckedChange={(v) => onChange({ ...state, showTranslation: v })}
              aria-label="Toggle Translation layer"
            />
            <span>Translation</span>
          </label>
        </div>

        {/* Copy + Export */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handleCopyAll}
            disabled={segments.length === 0}
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            Copy All
          </Button>

          {(["srt", "vtt", "txt", "json"] as ExportFormat[]).map((fmt) => (
            <Button
              key={fmt}
              size="sm"
              variant="secondary"
              disabled={!isReadyForExport}
              onClick={() => handleExport(fmt)}
              title={`Download .${fmt}`}
            >
              <Download className="h-3.5 w-3.5" />
              .{fmt}
            </Button>
          ))}
        </div>
      </div>

      {/* Search, Font Size, Optional Blur */}
      <div className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={state.searchQuery}
            onChange={(e) => onChange({ ...state, searchQuery: e.target.value })}
            placeholder="Search Japanese, romaji, or translation..."
            aria-label="Search transcript"
            className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-sm focus-visible:outline-2 focus-visible:outline-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Size</span>
            <input
              type="range"
              min={14}
              max={26}
              step={1}
              value={state.fontSize}
              onChange={(e) => onChange({ ...state, fontSize: Number(e.target.value) })}
              aria-label="Transcript font size"
              className="w-24 accent-primary cursor-pointer"
            />
            <span className="font-mono w-7 text-right">{state.fontSize}px</span>
          </label>

          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <Switch
              checked={state.blurExplicit}
              onCheckedChange={(v) => onChange({ ...state, blurExplicit: v })}
              aria-label="Blur explicit words in viewer"
            />
            <EyeOff className="h-3.5 w-3.5" />
            <span>Blur explicit words</span>
          </label>
        </div>
      </div>
    </Card>
  );
}
