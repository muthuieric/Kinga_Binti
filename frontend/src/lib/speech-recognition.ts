interface SpeechRecognitionResultEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: (event: Event & { error: string }) => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

const TYPE_INSTEAD = "Please type the narrative instead.";

function speechErrorMessage(code: string): string {
  if (code === "network") {
    return `Speech-to-text could not reach its online service. ${TYPE_INSTEAD}`;
  }
  if (code === "not-allowed" || code === "service-not-allowed") {
    return `Speech-to-text is blocked in this browser. ${TYPE_INSTEAD}`;
  }
  return `Speech-to-text failed (${code}). ${TYPE_INSTEAD}`;
}

/** Starts browser speech-to-text and returns a function that stops it. */
export function startSpeechRecognition(
  locale: string,
  onFinalText: (text: string) => void,
  onError: (message: string) => void,
) {
  const w = window as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) {
    onError(`This browser does not support speech-to-text. ${TYPE_INSTEAD}`);
    return () => {};
  }

  const recognition = new Ctor();
  recognition.lang = locale;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.onresult = (event) => {
    let text = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (result?.isFinal && result[0]) text += result[0].transcript + " ";
    }
    if (text.trim()) onFinalText(text.trim());
  };
  recognition.onerror = (event) => {
    // Silence and our own stop() are not failures.
    if (event.error === "no-speech" || event.error === "aborted") return;
    onError(speechErrorMessage(event.error));
  };
  try {
    recognition.start();
  } catch {
    onError(speechErrorMessage("could not start"));
  }
  return () => {
    try {
      recognition.stop();
    } catch {
      // ignore stop errors
    }
  };
}
