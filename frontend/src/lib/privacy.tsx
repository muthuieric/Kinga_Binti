"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useT } from "@/lib/i18n";

/** Counts how often the user pressed Hide. */
const HideContext = createContext<{ hides: number; hide: () => void }>({
  hides: 0,
  hide: () => {},
});
export const useHide = () => useContext(HideContext).hide;

/** Runs `action` whenever the user presses Hide. */
export function useOnHide(action: () => void) {
  const { hides } = useContext(HideContext);
  const latest = useRef(action);
  const seen = useRef(hides);
  useEffect(() => {
    latest.current = action;
  });
  useEffect(() => {
    if (seen.current === hides) return;
    seen.current = hides;
    latest.current();
  }, [hides]);
}

/** Whether a text is shown. Hide covers it again, so it is still covered when the page is back. */
export function useReveal(initial = false) {
  const { hides } = useContext(HideContext);
  // The number of hides at which it was shown. Another hide makes that outdated at once.
  const [shownAt, setShownAt] = useState(initial ? hides : -1);
  const setShown = useCallback((shown: boolean) => setShownAt(shown ? hides : -1), [hides]);
  return [shownAt === hides, setShown] as const;
}

const time = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Says nothing about the app. A modal dialog lies above everything, also above other dialogs. */
function NeutralScreen({ onOpen }: { onOpen: () => void }) {
  const { t } = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const [now, setNow] = useState(time);
  useEffect(() => {
    const element = dialog.current!;
    const { title } = document;
    document.title = time();
    element.showModal();
    const timer = setInterval(() => {
      setNow(time());
      document.title = time();
    }, 5_000);
    return () => {
      clearInterval(timer);
      document.title = title;
      element.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={now}
      // Escape must not bring the page back.
      onCancel={(e) => e.preventDefault()}
      onKeyDown={(e) => e.key === "Escape" && e.preventDefault()}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-neutral-100 text-neutral-800"
    >
      <div className="flex h-full flex-col items-center justify-center gap-10">
        <p className="font-sans text-6xl font-light">{now}</p>
        <button onClick={onOpen} className="min-h-12 rounded-full border border-neutral-500 px-8">
          {t("open")}
        </button>
      </div>
    </dialog>
  );
}

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [hides, setHides] = useState(0);
  const [hidden, setHidden] = useState(false);
  const hide = useCallback(() => {
    setHides((n) => n + 1);
    setHidden(true);
  }, []);
  const value = useMemo(() => ({ hides, hide }), [hides, hide]);
  return (
    <HideContext.Provider value={value}>
      {/* Also out of view should the browser not support modal dialogs. State is kept. */}
      <div className={hidden ? "invisible" : undefined}>{children}</div>
      {hidden && <NeutralScreen onOpen={() => setHidden(false)} />}
    </HideContext.Provider>
  );
}
