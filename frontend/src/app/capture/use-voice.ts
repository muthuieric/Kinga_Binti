import { useEffect, useRef, useState } from "react";
import { microphoneErrorMessage, useMediaRecorder } from "@/hooks/use-media-recorder";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { NarrativeLanguage } from "@/shared/domain";
import { explain } from "@/shared/errors";

/**
 * Records a voice and adds what was said to the story. Only our own server gets the recording. The
 * browser's built-in speech recognition must not be used here: it sends the narrator's voice to the
 * browser's maker. Recordings are never part of a draft and are gone when the form is left.
 */
export function useVoice(onSpoken: (text: string) => void) {
  const { t } = useT();
  const recorder = useMediaRecorder();
  const [state, setState] = useState<"idle" | "starting" | "recording">("idle");
  const [transcript, setTranscript] = useState<"none" | "busy" | "done" | "empty">("none");
  const [error, setError] = useState("");
  const [recording, setRecording] = useState<{ audio: Blob; language: string; url: string }>();

  /** The recording that is running is not wanted any more. */
  const dropped = useRef(false);

  useEffect(
    () => () => {
      if (recording) URL.revokeObjectURL(recording.url);
    },
    [recording],
  );

  async function transcribe(audio: Blob, language: string) {
    setError("");
    setTranscript("busy");
    try {
      const { transcript: spoken } = await api.transcribeAudio(audio, language);
      if (spoken) onSpoken(spoken);
      setTranscript(spoken ? "done" : "empty");
    } catch (e) {
      setTranscript("none");
      setError(t("notTranscribed", { reason: explain(t, e) }));
    }
  }

  async function start(language: NarrativeLanguage) {
    setError("");
    setTranscript("none");
    setRecording(undefined);
    setState("starting");
    dropped.current = false;
    try {
      const started = await recorder.start({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        // Short slices so chunks are never empty on short recordings
        timesliceMs: 250,
        onStop: (audio) => {
          setState("idle");
          if (dropped.current) return;
          setRecording({ audio, language, url: URL.createObjectURL(audio) });
          void transcribe(audio, language.toLowerCase());
        },
      });
      setState(started ? "recording" : "idle");
    } catch (e) {
      // Never fill in text here: anything in the box can be saved as a real story.
      setState("idle");
      setError(microphoneErrorMessage(t, e));
    }
  }

  /** Deletes the running recording before anything is sent, or else the last one. */
  function discard() {
    if (state === "recording") {
      dropped.current = true;
      return recorder.stop();
    }
    setError("");
    setTranscript("none");
    setRecording(undefined);
  }

  return {
    state,
    transcript,
    error,
    audioUrl: recording?.url,
    /** Something is being said or written down, so the form must stay as it is. */
    active: state !== "idle" || transcript === "busy",
    start,
    stop: recorder.stop,
    discard,
    retry:
      recording && error
        ? () => void transcribe(recording.audio, recording.language.toLowerCase())
        : undefined,
  };
}
export type Voice = ReturnType<typeof useVoice>;
