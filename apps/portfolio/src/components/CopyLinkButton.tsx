import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type CopyStatus = "idle" | "copied" | "error";

export function CopyLinkButton({
  path,
  label,
  className,
  showText = false,
  iconSize = 16,
}: {
  path: string;
  label: string;
  className: string;
  showText?: boolean;
  iconSize?: number;
}) {
  const [status, setStatus] = useState<CopyStatus>("idle");
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  async function copyLink() {
    window.clearTimeout(resetTimer.current);
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
      setStatus("copied");
    } catch {
      setStatus("error");
    }
    resetTimer.current = window.setTimeout(() => setStatus("idle"), 2400);
  }

  const feedback = status === "copied" ? "Copied link" : status === "error" ? "Copy failed" : "";
  return (
    <button
      type="button"
      onClick={() => void copyLink()}
      className={`${className} copy-link-button relative cursor-pointer`}
      aria-label={`${status === "copied" ? "Copied" : "Copy"} link to ${label}`}
      title={status === "copied" ? "Link copied" : `Copy link to ${label}`}
      data-copy-status={status}
    >
      {status === "copied" ? (
        <Check size={iconSize} aria-hidden="true" />
      ) : (
        <Copy size={iconSize} aria-hidden="true" />
      )}
      {showText && <span>{status === "idle" ? "Copy link" : feedback}</span>}
      <span aria-live="polite" className={showText ? "sr-only" : "copy-link-feedback"}>
        {feedback}
      </span>
    </button>
  );
}
