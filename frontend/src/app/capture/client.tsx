"use client";

import { useEffect, useRef, useState } from "react";
import { OutboxPanel } from "@/components/OutboxPanel";
import { toAnalysis } from "@/lib/analysis";
import { useAuth, useCan } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { drafts, newId, outbox, useDraftStatus } from "@/lib/outbox";
import { useOnHide } from "@/lib/privacy";
import {
  FIELD_LABEL,
  newAnswers,
  parseRemembered,
  rememberedKey,
  toRemembered,
  unanswered,
  type CaptureAnswers,
  type CaptureStep,
} from "@/shared/capture";
import { pseudonym } from "@/shared/domain";
import type { Draft } from "@/shared/draft";
import { errorMessage } from "@/shared/http";
import { ConsentStep } from "./consent-step";
import { DetailsStep } from "./details-step";
import { DraftPrompt } from "./draft-prompt";
import { ResultPanel, type CaptureResult } from "./result-panel";
import { SavedPanel } from "./saved-panel";
import { StoryStep } from "./story-step";
import { useVoice } from "./use-voice";

function loadRemembered(userId: string) {
  try {
    return parseRemembered(localStorage.getItem(rememberedKey(userId)));
  } catch {
    return parseRemembered(null); // storage is blocked
  }
}

interface Saved {
  code: string;
  /** Waits on this device. */
  queued: boolean;
  /** Only for users who may see it. */
  result?: { analysis: CaptureResult; label: string } | undefined;
}

function DraftNote() {
  const { t } = useT();
  const status = useDraftStatus();
  if (status === "none") return null;
  return (
    <p
      role="status"
      className={`text-sm ${status === "failed" ? "text-destructive" : "text-muted-foreground"}`}
    >
      {t(status === "failed" ? "draftFailed" : "draftSaved")}
    </p>
  );
}

export default function CaptureClient() {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const maySeeAnalysis = useCan("seeAnalysis");
  const { t } = useT();
  /** Undefined until it is known whether there is a draft. */
  const [draftFrom, setDraftFrom] = useState<string | null>();
  const [step, setStep] = useState<CaptureStep>("consent");
  /** The ID of the story and when the narrator said yes. Nothing can be entered without it. */
  const [consent, setConsent] = useState<{ id: string; at: string }>();
  const [text, setText] = useState("");
  const [answers, setAnswers] = useState(() => newAnswers(loadRemembered(userId)));
  const [missing, setMissing] = useState<(keyof CaptureAnswers)[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Saved>();
  const sending = useRef(false);
  const voice = useVoice((spoken) => setText((prev) => (prev ? `${prev} ${spoken}` : spoken)));

  useEffect(() => {
    let current = true;
    void drafts
      .find(userId)
      .catch(() => null) // no encrypted storage in this browser, so no draft either
      .then((savedAt) => current && setDraftFrom(savedAt));
    return () => {
      current = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!consent || step === "saved") return;
    const { id, at } = consent;
    drafts.save(userId, {
      id,
      consent_at: at,
      step: step === "details" ? "details" : "story",
      text,
      answers,
    });
  }, [userId, consent, step, text, answers]);

  useEffect(() => {
    const leaving = () => void drafts.flush();
    document.addEventListener("visibilitychange", leaving);
    window.addEventListener("pagehide", leaving);
    return () => {
      document.removeEventListener("visibilitychange", leaving);
      window.removeEventListener("pagehide", leaving);
      leaving();
    };
  }, []);
  useOnHide(() => void drafts.flush());

  const answer = (name: keyof CaptureAnswers, value: string) => {
    setAnswers((current) => ({ ...current, [name]: value }));
    setMissing((current) => current.filter((x) => x !== name));
  };

  /** Nothing about this narrator may be left for the next one. */
  function clearForm() {
    setConsent(undefined);
    setText("");
    setAnswers(newAnswers(loadRemembered(userId)));
    setMissing([]);
    setError("");
  }

  function resume(draft: Draft) {
    setConsent({ id: draft.id, at: draft.consent_at });
    setText(draft.text);
    setAnswers(draft.answers);
    setStep(draft.step);
    setDraftFrom(null);
  }

  async function save() {
    // State changes too late to stop a second tap.
    if (sending.current || !consent) return;
    setError("");
    const open = unanswered(answers);
    setMissing(open);
    if (open.length) {
      setError(t("pleaseAnswer", { fields: open.map((x) => t(FIELD_LABEL[x])).join(", ") }));
      return;
    }
    // The API trims too; marker positions in its reply refer to the trimmed text.
    const narrative = text.trim();
    sending.current = true;
    setBusy(true);
    try {
      const outcome = await outbox.submit({
        ...answers,
        narrative,
        consent_given: true,
        narrative_id: consent.id,
        recorded_at: consent.at,
      });
      try {
        localStorage.setItem(rememberedKey(userId), toRemembered(answers));
      } catch {
        // Only means choosing them again next time.
      }
      const code = pseudonym(consent.id);
      const analysis = outcome.status === "sent" ? outcome.response.analysis : null;
      setSaved({
        code,
        queued: outcome.status === "queued",
        result:
          maySeeAnalysis && analysis
            ? {
                label: answers.label,
                analysis: {
                  a: toAnalysis(analysis, narrative, answers.language === "Maa" ? "maa" : "sw"),
                  id: code,
                  text: narrative,
                  notes: analysis.cultural_context_notes || "",
                },
              }
            : undefined,
      });
      setStep("saved");
      clearForm();
      await drafts.clear(userId).catch(() => {});
    } catch (err) {
      setError(errorMessage(err, t("submissionFailed")));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const screen = () => {
    if (draftFrom)
      return (
        <DraftPrompt
          userId={userId}
          savedAt={draftFrom}
          onResume={resume}
          onDelete={async () => {
            await drafts.clear(userId);
            setDraftFrom(null);
          }}
        />
      );
    if (step === "saved" && saved)
      return (
        <div className="space-y-6">
          <SavedPanel
            code={saved.code}
            queued={saved.queued}
            onRecordAnother={() => {
              setSaved(undefined);
              setStep("consent");
            }}
          />
          {saved.result && (
            <div className="card-soft mx-auto max-w-2xl p-4 sm:p-6">
              <ResultPanel result={saved.result.analysis} groundTruth={saved.result.label} />
            </div>
          )}
        </div>
      );
    if (step === "story" && consent)
      return (
        <StoryStep
          language={answers.language}
          onLanguage={(language) => answer("language", language)}
          text={text}
          onText={setText}
          voice={voice}
          onBack={() => setStep("consent")}
          onNext={() => setStep("details")}
        >
          <DraftNote />
        </StoryStep>
      );
    if (step === "details" && consent)
      return (
        <DetailsStep
          answers={answers}
          missing={missing}
          onAnswer={answer}
          error={error}
          busy={busy}
          onBack={() => setStep("story")}
          onSave={() => void save()}
        >
          <DraftNote />
        </DetailsStep>
      );
    return (
      <ConsentStep
        hasStory={!!text.trim()}
        onYes={() => {
          setConsent((given) => given ?? { id: newId(), at: new Date().toISOString() });
          setStep("story");
        }}
        onNo={() => {
          clearForm();
          void drafts.clear(userId).catch(() => {});
        }}
      />
    );
  };

  return (
    <>
      <OutboxPanel />
      {draftFrom !== undefined && screen()}
    </>
  );
}
