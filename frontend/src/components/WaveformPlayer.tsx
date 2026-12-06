"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2 } from "lucide-react";
import WaveSurfer from "wavesurfer.js";

import { Button, Card } from "@/components/ui/primitives";
import { formatTimestamp } from "@/lib/utils";

export interface SeekRequest {
  time: number;
  nonce: number;
}

export function WaveformPlayer({
  audioUrl,
  seekRequest,
  onTimeUpdate,
}: {
  audioUrl: string;
  seekRequest: SeekRequest | null;
  onTimeUpdate: (time: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  onTimeUpdateRef.current = onTimeUpdate;

  const [audioReady, setAudioReady] = useState(false);
  const [waveformReady, setWaveformReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;

    const handleLoadedMetadata = () => {
      setAudioReady(true);
      if (Number.isFinite(audioEl.duration)) {
        setDuration(audioEl.duration);
      }
    };
    const handleCanPlay = () => setAudioReady(true);
    const handlePlay = () => setPlaying(true);
    const handlePause = () => setPlaying(false);
    const handleEnded = () => setPlaying(false);
    const handleTimeUpdate = () => {
      const t = audioEl.currentTime;
      setCurrentTime(t);
      onTimeUpdateRef.current(t);
    };

    audioEl.addEventListener("loadedmetadata", handleLoadedMetadata);
    audioEl.addEventListener("canplay", handleCanPlay);
    audioEl.addEventListener("play", handlePlay);
    audioEl.addEventListener("pause", handlePause);
    audioEl.addEventListener("ended", handleEnded);
    audioEl.addEventListener("timeupdate", handleTimeUpdate);

    let ws: WaveSurfer | null = null;
    if (containerRef.current) {
      ws = WaveSurfer.create({
        container: containerRef.current,
        media: audioEl,
        waveColor: "#6366f180",
        progressColor: "#6366f1",
        cursorColor: "#a5b4fc",
        barWidth: 2,
        barGap: 2,
        barRadius: 2,
        height: 64,
        normalize: true,
      });
      ws.on("ready", () => {
        setWaveformReady(true);
        setAudioReady(true);
        const dur = ws?.getDuration() || 0;
        if (dur > 0) setDuration(dur);
      });
    }

    return () => {
      audioEl.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audioEl.removeEventListener("canplay", handleCanPlay);
      audioEl.removeEventListener("play", handlePlay);
      audioEl.removeEventListener("pause", handlePause);
      audioEl.removeEventListener("ended", handleEnded);
      audioEl.removeEventListener("timeupdate", handleTimeUpdate);
      ws?.destroy();
    };
  }, [audioUrl]);

  useEffect(() => {
    const audioEl = audioRef.current;
    if (!seekRequest || !audioEl) return;
    audioEl.currentTime = Math.max(0, seekRequest.time);
    audioEl.play().catch(() => {});
  }, [seekRequest]);

  const togglePlay = () => {
    const audioEl = audioRef.current;
    if (!audioEl) return;
    if (audioEl.paused) {
      audioEl.play().catch(() => {});
    } else {
      audioEl.pause();
    }
  };

  const cycleSpeed = () => {
    const speeds = [0.75, 1, 1.25, 1.5];
    const next = speeds[(speeds.indexOf(playbackRate) + 1) % speeds.length];
    setPlaybackRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <Card className="p-4 sm:p-5">
      <audio ref={audioRef} src={audioUrl} preload="metadata" className="hidden" />
      <div className="flex flex-col gap-3">
        <div className="relative">
          <div ref={containerRef} className={waveformReady ? "w-full" : "w-full opacity-0 h-0 overflow-hidden"} />
          {!waveformReady && (
            <div
              role="slider"
              tabIndex={0}
              aria-label="Audio seek bar"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
              onClick={(e) => {
                if (!audioRef.current || duration <= 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                audioRef.current.currentTime = ratio * duration;
              }}
              className="h-10 w-full cursor-pointer rounded-xl bg-muted/70 flex items-center px-2"
            >
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-100"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              size="icon"
              onClick={togglePlay}
              disabled={!audioReady}
              aria-label={playing ? "Pause audio" : "Play audio"}
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </Button>
            <span className="font-mono text-xs text-muted-foreground">
              {formatTimestamp(currentTime)} / {formatTimestamp(duration)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-muted-foreground hidden sm:inline" />
            <Button
              size="sm"
              variant="outline"
              onClick={cycleSpeed}
              disabled={!audioReady}
              aria-label="Change playback speed"
            >
              {playbackRate}x
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
