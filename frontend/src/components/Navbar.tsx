"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AudioLines, History, Moon, Server, Sun, X } from "lucide-react";
import { toast } from "sonner";

import { useTheme } from "@/components/ThemeProvider";
import { Button, Card } from "@/components/ui/primitives";
import { getApiBase, isCustomApiBase, setApiBase } from "@/lib/api";
import { cn } from "@/lib/utils";

export function Navbar() {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();

  const [panelOpen, setPanelOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [usingRemote, setUsingRemote] = useState(false);

  useEffect(() => {
    setUsingRemote(isCustomApiBase());
    setUrlInput(isCustomApiBase() ? getApiBase() : "");
  }, []);

  const handleSaveBackend = (e: React.FormEvent) => {
    e.preventDefault();
    const next = setApiBase(urlInput);
    const custom = isCustomApiBase();
    setUsingRemote(custom);
    setUrlInput(custom ? next : "");
    setPanelOpen(false);
    toast.success(custom ? `Connected to remote backend: ${next}` : "Switched back to local backend");
    window.location.reload();
  };

  const handleResetLocal = () => {
    setApiBase("");
    setUsingRemote(false);
    setUrlInput("");
    setPanelOpen(false);
    toast.success("Switched back to local backend");
    window.location.reload();
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-base font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-primary rounded-lg"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <AudioLines className="h-5 w-5" />
          </span>
          <span>HarflyAudi</span>
          <span className="hidden rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground sm:inline">
            日本語
          </span>
        </Link>

        <nav className="flex items-center gap-2" aria-label="Main navigation">
          <Button
            variant={usingRemote ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setPanelOpen((o) => !o)}
            title="Switch between Local CPU and Remote Colab GPU backend"
          >
            <Server className="h-4 w-4" />
            <span className="hidden sm:inline">{usingRemote ? "Remote GPU" : "Local"}</span>
          </Button>

          <Link
            href="/history"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary",
              pathname === "/history" ? "bg-muted text-foreground" : "text-muted-foreground"
            )}
          >
            <History className="h-4 w-4" />
            <span>History</span>
          </Link>

          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </nav>
      </div>

      {panelOpen && (
        <div className="mx-auto max-w-6xl px-4 pb-3 sm:px-6">
          <Card className="p-4">
            <form onSubmit={handleSaveBackend} className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex-1 space-y-1">
                <label htmlFor="remote-api-url" className="block text-xs font-medium text-muted-foreground">
                  Remote GPU Backend URL (paste Colab trycloudflare.com URL, or leave blank for Local)
                </label>
                <input
                  id="remote-api-url"
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://xxxx.trycloudflare.com"
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary"
                />
              </div>
              <div className="flex items-center gap-2 self-end">
                <Button type="submit" size="sm">
                  Connect
                </Button>
                {usingRemote && (
                  <Button type="button" size="sm" variant="outline" onClick={handleResetLocal}>
                    Use Local
                  </Button>
                )}
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Close backend switcher"
                  onClick={() => setPanelOpen(false)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </header>
  );
}
