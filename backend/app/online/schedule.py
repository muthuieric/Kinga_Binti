"""Automatic searches, and deletion on time. Runs in a thread of the worker (see worker.py)."""

import logging
import threading

from ..config import settings
from ..database import StorageError, transaction
from ..routers.lexicon_router import load_added_terms
from . import sources, store
from .topics import SEARCH

logger = logging.getLogger("online")

CHECK_SECONDS = 60
# Between two topics, so that no site is asked too often.
PAUSE_SECONDS = max(sources.PAUSE_SECONDS.values()) + 1


def search_all(org_id: str, stopped: threading.Event) -> None:
    """Every source that is ready, for every topic. A source that fails does not stop the others."""
    for topic in SEARCH:
        for source in sources.SOURCES:
            if stopped.is_set():
                return
            if source == "sample" or not sources.ready(source):
                continue
            try:
                found, problems = sources.collect(source, topic)
            except sources.SourceError as exc:
                store.failed(org_id, source, topic, str(exc))
                continue
            store.save(found, source, topic, org_id, problems=problems)
        stopped.wait(PAUSE_SECONDS)


def run_due(stopped: threading.Event) -> None:
    with transaction() as conn:  # also while nobody opens the page
        store.delete_expired(conn)
    while settings.ONLINE_LIVE and not stopped.is_set() and (org_id := store.claim_due()):
        load_added_terms()
        logger.info("Automatic online search.")
        search_all(org_id, stopped)


def start(stopped: threading.Event) -> None:
    """In a thread of its own, so that nobody waits longer for a translation."""

    def loop() -> None:
        while not stopped.is_set():
            try:
                run_due(stopped)
            except StorageError:
                logger.error("Online sources: the database cannot be reached.")
            except Exception as exc:  # must not end the deletion on time
                logger.error("Online sources failed: %s", type(exc).__name__)
            stopped.wait(CHECK_SECONDS)

    threading.Thread(target=loop, name="online", daemon=True).start()
