"use client";

import { useState, useRef, useCallback } from "react";
import { api } from "@/lib/api";
import { PageHead } from "@/components/AppShell";
import {
  Languages,
  Loader2,
  Copy,
  Check,
  Sparkles,
  ArrowRight,
  Mic,
  MicOff,
  Square,
  AudioLines,
} from "lucide-react";

const GLOSS: [string, string][] = [
  ["female genital mutilation", "emuratare oo ntoyie"],
  ["circumcision", "emuratare"],
  ["child marriage", "enkiyieu e nkera"],
  ["early marriage", "enkiyieu e nkera"],
  ["girls", "intoyie"],
  ["girl", "entito"],
  ["children", "inkera"],
  ["child", "enkerai"],
  ["school", "osukul"],
  ["education", "enkisoma"],
  ["protect", "aring'are"],
  ["community", "olosho"],
  ["mother", "yieyio"],
  ["father", "papa"],
  ["elders", "ilpayiani"],
  ["health", "eseriani"],
  ["stop", "aitoki"],
  ["future", "enkata naaponu"],
  ["thank you", "ashe oleng"],
  ["we", "iyiook"],
  ["our", "lang"],
  ["and", "o"],
  ["is", "ena"],
  ["the", ""],
  ["must", "keyielo"],
  ["go to", "nilo"],
  ["harmful", "torrono"],
  ["love", "anyor"],
  ["peace", "eserian"],
  ["help", "aretoo"],
];

const EXAMPLES_EN = [
  "Protect our girls and send them to school.",
  "Stop child marriage — every girl deserves a future.",
  "Elders and mothers, thank you for protecting our children.",
];

const EXAMPLES_SWH = [
  "Komesha ukeketaji wa wasichana na ndoa za utotoni katika jamii yetu.",
  "Wasichana wanastahili kupata elimu na kulindwa dhidi ya mila zenye madhara.",
  "Wazee na wazazi wanakataa tohara ya wasichana kwa mustakabali mwema.",
];

type TranslationMode = "en_to_maa" | "en_to_swh" | "swh_to_en";

function ruleBasedGlossary(text: string) {
  let out = text.toLowerCase();
  const used: [string, string][] = [];
  for (const [en, maa] of GLOSS) {
    const re = new RegExp(`\\b${en}\\b`, "g");
    if (re.test(out)) {
      used.push([en, maa]);
      out = out.replace(re, maa);
    }
  }
  out = out.replace(/\s+/g, " ").trim();
  return {
    out: out.charAt(0).toUpperCase() + out.slice(1),
    used,
  };
}

export default function TranslateClient() {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<TranslationMode>("en_to_maa");
  const [res, setRes] = useState<{ out: string; used: [string, string][]; source?: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // ── Recording state ──────────────────────────────────────────────────────
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const sourceLang = mode === "swh_to_en" ? "swahili" : "english";
  const targetLang = mode === "en_to_maa" ? "maa" : mode === "en_to_swh" ? "swahili" : "english";

  // Language to send to Whisper for the current mode
  const whisperLang = mode === "swh_to_en" ? "swahili" : "english";

  const startRecording = useCallback(async () => {
    setRecError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/ogg")
        ? "audio/ogg"
        : "";

      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = mr;
      chunksRef.current = [];

      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mr.onstop = async () => {
        // Stop microphone tracks
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        if (chunksRef.current.length === 0) return;
        const blob = new Blob(chunksRef.current, {
          type: mimeType || "audio/webm",
        });
        chunksRef.current = [];

        // Send to Whisper backend
        setTranscribing(true);
        try {
          const r = await api.transcribeAudio(blob, whisperLang);
          if (r.transcript) {
            setText((prev) => (prev ? prev + " " + r.transcript : r.transcript));
          }
        } catch (e) {
          setRecError(
            e instanceof Error ? e.message : "Transcription failed — is the backend running?",
          );
        } finally {
          setTranscribing(false);
        }
      };

      mr.start(1000); // collect in 1 s chunks
      setRecording(true);
    } catch (e) {
      if (e instanceof DOMException && e.name === "NotAllowedError") {
        setRecError("Microphone access denied. Please allow mic access in your browser.");
      } else {
        setRecError(e instanceof Error ? e.message : "Could not start recording.");
      }
    }
  }, [whisperLang]);

  const stopRecording = useCallback(() => {
    mediaRecorderRef.current?.stop();
    setRecording(false);
  }, []);

  const modeTitle =
    mode === "en_to_maa"
      ? "English → Maa"
      : mode === "en_to_swh"
        ? "English → Swahili"
        : "Swahili → English";

  const targetLabel =
    mode === "en_to_maa"
      ? "Maa"
      : mode === "en_to_swh"
        ? "Swahili"
        : "English";

  const activeExamples = mode === "swh_to_en" ? EXAMPLES_SWH : EXAMPLES_EN;

  const go = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setCopied(false);
    try {
      const r = await api.translate(text, targetLang, sourceLang);
      const glossaryMatches = mode === "en_to_maa" ? ruleBasedGlossary(text).used : [];
      setRes({
        out: r.translated_text || r.translation || "",
        used: glossaryMatches,
        source: mode === "en_to_maa" ? "NLLB-200 + LoRA" : "NLLB-200 Native",
      });
    } catch (e) {
      if (mode === "en_to_maa") {
        const fallback = ruleBasedGlossary(text);
        if (fallback.used.length > 0) {
          setRes({
            out: fallback.out,
            used: fallback.used,
            source: "Dialect Glossary Fallback",
          });
          return;
        }
      }
      const message = e instanceof Error ? e.message : "connection error";
      setRes({
        out: `Translation service unavailable: ${message}. Please ensure the backend is running.`,
        used: [],
      });
    } finally {
      setBusy(false);
    }
  };

  const copyToClipboard = async () => {
    if (!res?.out) return;
    try {
      await navigator.clipboard.writeText(res.out);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <>
      <PageHead
        eyebrow="Role 02 · Outreach Translator"
        title={modeTitle}
        desc={
          mode === "swh_to_en"
            ? "Translate Swahili field notes and community reports into English."
            : `Write an awareness message in English. The app drafts a ${targetLabel} version for your outreach team.`
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-soft flex flex-col p-6 shadow-sm">
          <label
            htmlFor="source-input"
            className="mb-2 text-sm font-medium flex items-center justify-between"
          >
            <span>{sourceLang === "swahili" ? "Swahili" : "English"} source message</span>
            <span className="text-xs text-muted-foreground">{text.length} chars</span>
          </label>
          <textarea
            id="source-input"
            rows={7}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              sourceLang === "swahili"
                ? "mfano: Komesha ukeketaji wa wasichana na ndoa za utotoni..."
                : "e.g. Protect our girls and send them to school."
            }
            className="w-full flex-1 rounded-xl border bg-card px-4 py-3 text-base outline-none focus:ring-2 focus:ring-ring transition"
          />

          {/* ── Live recording bar ───────────────────────────────────────── */}
          <div className="mt-3 flex items-center gap-3">
            {!recording ? (
              <button
                type="button"
                onClick={startRecording}
                disabled={transcribing}
                title={`Record ${sourceLang === "swahili" ? "Swahili" : "English"} speech (Whisper STT)`}
                className="inline-flex items-center gap-2 rounded-full border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-red-50 hover:border-red-300 hover:text-red-600 dark:hover:bg-red-950 dark:hover:text-red-400 active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed shadow-xs cursor-pointer"
              >
                {transcribing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
                    <span className="text-amber-600 dark:text-amber-400">Transcribing…</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4 text-muted-foreground" />
                    <span>Record voice</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-2 rounded-full border border-red-400 bg-red-500 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600 active:scale-95 transition shadow-sm cursor-pointer animate-pulse"
              >
                <Square className="h-3.5 w-3.5 fill-white" />
                <span>Stop recording</span>
                <AudioLines className="h-4 w-4 opacity-80" />
              </button>
            )}

            {recording && (
              <span className="text-xs text-red-500 font-medium flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                Live · Whisper-small
              </span>
            )}

            {recError && (
              <span className="text-xs text-destructive flex items-center gap-1.5">
                <MicOff className="h-3.5 w-3.5" />
                {recError}
              </span>
            )}
          </div>

          <div className="mt-2 flex flex-wrap gap-2 items-center">
            <span className="text-xs font-medium text-muted-foreground mr-1">Quick examples:</span>
            {activeExamples.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => setText(e)}
                className="cursor-pointer rounded-full border bg-background px-3 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition active:scale-95"
              >
                {e}
              </button>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t">
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
              Translation Mode & Pair
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode("en_to_maa");
                  setRes(null);
                }}
                className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition cursor-pointer ${
                  mode === "en_to_maa"
                    ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary shadow-xs"
                    : "border-border bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-semibold text-xs">EN → Maa</span>
                  <span className="rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-medium text-amber-700 dark:text-amber-400">
                    LoRA
                  </span>
                </div>
                <span className="mt-1 text-[11px] text-muted-foreground">
                  English to Maa
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode("en_to_swh");
                  setRes(null);
                }}
                className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition cursor-pointer ${
                  mode === "en_to_swh"
                    ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary shadow-xs"
                    : "border-border bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-semibold text-xs">EN → Swahili</span>
                  <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-medium text-emerald-700 dark:text-emerald-400">
                    Native
                  </span>
                </div>
                <span className="mt-1 text-[11px] text-muted-foreground">
                  English to Kiswahili
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode("swh_to_en");
                  setRes(null);
                }}
                className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition cursor-pointer ${
                  mode === "swh_to_en"
                    ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary shadow-xs"
                    : "border-border bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-semibold text-xs">Swahili → EN</span>
                  <span className="rounded-full bg-blue-500/10 px-1.5 py-0.5 text-[9px] font-medium text-blue-700 dark:text-blue-400">
                    Native
                  </span>
                </div>
                <span className="mt-1 text-[11px] text-muted-foreground">
                  Swahili to English
                </span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={go}
            disabled={busy || !text.trim()}
            className="mt-5 flex items-center justify-center gap-2.5 rounded-full bg-primary py-3.5 px-6 font-semibold text-primary-foreground shadow-md transition-all hover:brightness-105 hover:shadow-lg active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {busy ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Translating to {targetLabel} with AI model…</span>
              </>
            ) : (
              <>
                <Languages className="h-5 w-5" />
                <span>Translate to {targetLabel}</span>
                <ArrowRight className="h-4 w-4 opacity-75" />
              </>
            )}
          </button>
          {busy && (
            <p className="mt-2 text-center text-xs text-muted-foreground animate-pulse">
              Running NLLB-200 seq2seq translation on CPU. Please wait a few seconds…
            </p>
          )}
        </div>

        <div className="card-soft flex flex-col p-6 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium">{targetLabel} translation</p>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium border ${
                mode === "en_to_maa"
                  ? "bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-300"
                  : mode === "en_to_swh"
                    ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-300"
                    : "bg-blue-500/10 text-blue-700 border-blue-500/20 dark:text-blue-300"
              }`}
            >
              {mode === "en_to_maa" ? "NLLB-200 + LoRA" : "NLLB-200 Native"}
            </span>
          </div>
          <div className="flex-1 rounded-xl bg-muted/70 border p-4.5 min-h-[160px] flex items-center">
            {res ? (
              <p className="font-display text-2xl leading-relaxed text-foreground select-text">
                {res.out}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground flex items-center gap-2">
                Click translate to generate a draft in {targetLabel}.
              </p>
            )}
          </div>

          {mode === "en_to_maa" && res && res.used.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="w-full text-xs font-medium text-muted-foreground">
                Cultural lexicon matches:
              </span>
              {res.used
                .filter(([, m]) => m)
                .map(([en, m]) => (
                  <span
                    key={en}
                    className="rounded-full border bg-background px-3 py-1 text-xs shadow-xs"
                  >
                    <b className="text-primary">{en}</b> → <span className="font-medium">{m}</span>
                  </span>
                ))}
            </div>
          )}

          {res && (
            <div className="mt-5 flex items-center justify-between border-t pt-4">
              <button
                type="button"
                onClick={copyToClipboard}
                className="cursor-pointer inline-flex items-center gap-2 rounded-full border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted active:scale-95 transition shadow-xs"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600" />
                    <span className="text-emerald-600">Copied to clipboard!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-muted-foreground" />
                    <span>Copy draft</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
