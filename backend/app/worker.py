"""
Runs the jobs in the queue (see jobs.py), one at a time:  python -m app.worker

A model is loaded by the first job that needs it. SIGTERM and SIGINT (Ctrl+C) let the current job
finish; a second signal gives it back to the queue and stops at once. Several workers can run side
by side, but each one loads its own copy of the models.
"""

import logging
import os
import signal
import threading
import traceback
from contextlib import contextmanager
from typing import Any, Callable, Dict, Iterator, Optional

from . import jobs
from .database import (
    NotReviewedYet, StorageError, User, close_pool, get_narrative_text, open_pool,
)

logger = logging.getLogger("worker")

# Short, because someone is waiting. The question is one small query.
POLL_SECONDS = 0.25
CLEAN_UP_SECONDS = 60
RENEW_SECONDS = 20

_GENERAL_FAILURE = "This could not be done. Please try again."


class JobRefused(ValueError):
    """The job can never succeed. The message is shown to the user."""


# --- What each job does ------------------------------------------------------------------------
# The imports are inside, so that a worker holds only the models that it uses.


def _translator() -> Any:
    from .nlp.translator import TranslatorUnavailable, get_translator

    try:
        return get_translator()
    except TranslatorUnavailable as exc:  # trying again would not help
        logger.error("Translation is not set up: %s", exc)
        raise JobRefused("This is not available on this server.") from exc


def _translate(job: Dict[str, Any]) -> Dict[str, Any]:
    from .nlp.translator import with_notices

    p = job["payload_json"]
    return with_notices(_translator().translate(
        p["text"], p["target_language"], p["max_new_tokens"], p["source_language"]
    ))


def _translate_batch(job: Dict[str, Any]) -> Dict[str, Any]:
    from .nlp.translator import with_notices

    p = job["payload_json"]
    results = _translator().translate_batch(
        p["texts"], p["target_language"], p["source_language"]
    )
    return {"count": len(results), "results": [with_notices(r) for r in results]}


def _transcribe(job: Dict[str, Any]) -> Dict[str, Any]:
    from .routers.transcribe import InvalidAudio, SpeechUnavailable, transcribe_recording

    try:
        return transcribe_recording(job["payload_file"], job["payload_json"]["language"])
    except InvalidAudio as exc:
        raise JobRefused(str(exc)) from exc
    except SpeechUnavailable as exc:  # trying again would not help
        logger.error("Transcription is not set up: %s", exc)
        raise JobRefused("This is not available on this server.") from exc


def _classify(job: Dict[str, Any]) -> Dict[str, Any]:
    """Analyses a stored narrative with the current lexicon. The stored analysis stays as it is."""
    from .nlp.classifier import classifier_engine
    from .routers.lexicon_router import load_added_terms

    narrative_id = job["payload_json"]["narrative_id"]
    user = User(job["created_by_user_id"], job["org_id"], job["payload_json"]["role"], False, None)
    try:
        stored = get_narrative_text(narrative_id, user)
    except NotReviewedYet:
        raise JobRefused("Review this story first.")
    if stored is None:  # e.g. consent was withdrawn while the job was waiting
        raise JobRefused("There is no such narrative.")
    load_added_terms()
    return {
        "narrative_id": narrative_id,
        "analysis": classifier_engine.analyze_text(stored["narrative"], stored["language"]),
    }


HANDLERS: Dict[str, Callable[[Dict[str, Any]], Dict[str, Any]]] = {
    "translate": _translate,
    "translate_batch": _translate_batch,
    "transcribe": _transcribe,
    "classify": _classify,
}


# --- Running them ------------------------------------------------------------------------------


@contextmanager
def _renewing(job: Dict[str, Any]) -> Iterator[None]:
    """Tells the other workers that this one is still busy with the job."""
    done = threading.Event()

    def renew() -> None:
        while not done.wait(RENEW_SECONDS):
            try:
                if not jobs.renew(job):
                    return
            except StorageError:
                logger.warning("Job %s could not be renewed.", job["id"])

    thread = threading.Thread(target=renew, name="renew", daemon=True)
    thread.start()
    try:
        yield
    finally:
        done.set()
        thread.join()


def _describe(exc: BaseException) -> str:
    """The type and place of an error. Its message could quote what a narrator said."""
    frames = traceback.extract_tb(exc.__traceback__)
    place = f" at {os.path.basename(frames[-1].filename)}:{frames[-1].lineno}" if frames else ""
    return type(exc).__name__ + place


def run_job(job: Dict[str, Any]) -> None:
    logger.info("Job %s (%s): attempt %s.", job["id"], job["job_type"], job["attempts"])
    try:
        with _renewing(job):
            result = HANDLERS[job["job_type"]](job)
        saved = jobs.complete(job, result)
        logger.info("Job %s %s.", job["id"], "completed" if saved else "was taken over")
    except JobRefused as exc:
        logger.info("Job %s was refused.", job["id"])
        jobs.fail(job, str(exc), retry=False)
    except ImportError as exc:
        logger.error("Job %s needs a package that is not installed: %s", job["id"], exc.name)
        jobs.fail(job, "This is not available on this server.", retry=False)
    except Exception as exc:
        logger.error("Job %s failed: %s", job["id"], _describe(exc))
        jobs.fail(job, _GENERAL_FAILURE, retry=True)


class Worker:
    def __init__(self) -> None:
        self._stop = threading.Event()
        self._current: Optional[Dict[str, Any]] = None

    def stop(self) -> None:
        if not self._stop.is_set():
            logger.info("Stopping%s.", " after the current job" if self._current else "")
            self._stop.set()
            return
        logger.warning("Stopping at once.")
        if self._current:
            # In a thread of its own, to give up after 5 seconds if the database does not answer.
            release = threading.Thread(target=jobs.release, args=(self._current,), daemon=True)
            release.start()
            release.join(5)
        os._exit(1)

    def stop_on_signals(self) -> None:
        """
        Waits for the signals in a thread of its own. A signal handler would interrupt the main
        thread anywhere, e.g. while it writes to the log, and the request to stop could get lost.
        Call this before any other thread starts, because threads inherit what is blocked.
        """
        signals = {signal.SIGTERM, signal.SIGINT}
        signal.pthread_sigmask(signal.SIG_BLOCK, signals)

        def wait() -> None:
            while True:
                signal.sigwait(signals)
                self.stop()

        threading.Thread(target=wait, name="signals", daemon=True).start()

    def run_once(self) -> bool:
        """Runs one job. False if none is due."""
        self._current = jobs.claim_job()
        if self._current is None:
            return False
        try:
            run_job(self._current)
        finally:
            self._current = None
        return True

    def run(self) -> None:
        waited = CLEAN_UP_SECONDS  # clean up at the start
        while not self._stop.is_set():
            try:
                if waited >= CLEAN_UP_SECONDS:
                    jobs.clean_up()
                    waited = 0
                if self.run_once():
                    # Counted as a pause too, so that a long queue does not put off the cleaning.
                    waited += POLL_SECONDS
                    continue
                pause = POLL_SECONDS
            except StorageError as exc:
                logger.error("The queue cannot be reached: %s", _describe(exc.__cause__ or exc))
                pause = 5
            self._stop.wait(pause)
            waited += pause


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
    )
    worker = Worker()
    worker.stop_on_signals()
    open_pool()
    logger.info("Waiting for jobs.")
    worker.run()
    close_pool()
    logger.info("Stopped.")


if __name__ == "__main__":
    main()
