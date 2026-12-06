"use client";

import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";

import { Button, Card } from "@/components/ui/primitives";

const STORAGE_KEY = "harfly_18plus_acknowledged";

export function AdultNoticeModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const ack = localStorage.getItem(STORAGE_KEY);
    if (!ack) {
      setOpen(true);
    }
  }, []);

  const handleAcknowledge = () => {
    localStorage.setItem(STORAGE_KEY, "1");
    setOpen(false);
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="adult-notice-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <Card className="w-full max-w-md space-y-4 p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <h2 id="adult-notice-title" className="text-lg font-semibold">
              18+ Unfiltered Transcript Notice
            </h2>
            <p className="text-xs text-muted-foreground">One-time notice</p>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-muted-foreground">
          This application transcribes and translates audio locally without profanity
          filtering, word masking, or content moderation. Generated transcripts and
          translations may contain explicit or NSFW language exactly as spoken in the
          uploaded media.
        </p>

        <div className="flex justify-end pt-2">
          <Button onClick={handleAcknowledge} autoFocus>
            I Understand (18+)
          </Button>
        </div>
      </Card>
    </div>
  );
}
