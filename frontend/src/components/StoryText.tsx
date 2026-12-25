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
      className="btn btn-secondary shrink-0 px-4"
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
    <div className="space-y-3">
      {shown && (
        <p className={`max-w-prose leading-relaxed break-words whitespace-pre-wrap ${className}`}>
          {text || t("textUnavailable")}
        </p>
      )}
      <RevealButton shown={shown} onChange={setShown} code={code} />
    </div>
  );
}
