import { useCallback, useEffect, useRef, useState } from "react";
import type { Translate } from "@/shared/i18n";

const MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/ogg"];

/** Explains why recording could not start. */
export function microphoneErrorMessage(t: Translate, e: unknown): string {
  if (!navigator.mediaDevices) {
    return t("micUnavailable");
  }
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError") {
    return t("micDenied");
  }
  if (name === "NotFoundError") return t("micMissing");
  return t("recFailed");
}

interface StartOptions {
  audio?: MediaTrackConstraints | true;
  /** How often recorded data is flushed, in ms. */
  timesliceMs: number;
  onStop: (recording: Blob) => void;
}

/** Microphone recording. Releases the microphone on stop and when the page is left. */
export function useMediaRecorder() {
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const mountedRef = useRef(false);

  const release = useCallback(() => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    recorder?.stream.getTracks().forEach((t) => t.stop());
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (recorderRef.current) recorderRef.current.onstop = null;
      release();
    };
  }, [release]);

  /** Resolves to false if the page was left before recording could begin. */
  const start = useCallback(
    async ({ audio = true, timesliceMs, onStop }: StartOptions) => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      try {
        const mimeType = MIME_TYPES.find((m) => MediaRecorder.isTypeSupported(m));
        const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        const chunks: Blob[] = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };
        recorder.onstop = () => {
          release();
          setRecording(false);
          onStop(new Blob(chunks, { type: mimeType ?? (recorder.mimeType || "audio/webm") }));
        };
        recorder.start(timesliceMs);
        recorderRef.current = recorder;
        setRecording(true);
        return true;
      } catch (e) {
        stream.getTracks().forEach((t) => t.stop());
        throw e;
      }
    },
    [release],
  );

  const stop = useCallback(() => recorderRef.current?.stop(), []);

  return { recording, start, stop };
}
