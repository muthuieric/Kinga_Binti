"use client";

import { Eye, EyeOff } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useReveal } from "@/lib/privacy";

export function RevealButton({
  shown,
  onChange,
  code,
}: {
  shown: boolean;
  onChange: (shown: boolean) => void;
  /** Which story it is, for screen readers. */
  code?: string | undefined;
}) {
  const { t } = useT();
  const Icon = shown ? EyeOff : Eye;
  return (
    <button
      type="button"
      aria-expanded={shown}
      onClick={() => onChange(!shown)}
      className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full border bg-card px-4 text-sm font-medium"
    >
      <Icon aria-hidden className="h-4 w-4" />
      {t(shown ? "storyMask" : "storyShow")}
      {code && <span className="sr-only"> {code}</span>}
    </button>
  );
}

/** A narrator's words. Covered until someone asks for them, because others may see the screen. */
export function StoryText({
  text,
  code,
  className = "",
}: {
  text: string;
  code?: string;
  className?: string;
}) {
  const { t } = useT();
  const [shown, setShown] = useReveal();
  return (
    <div className="space-y-2">
      {shown && (
        <p className={`break-words whitespace-pre-wrap ${className}`}>
          {text || t("textUnavailable")}
        </p>
      )}
      <RevealButton shown={shown} onChange={setShown} code={code} />
    </div>
  );
}
