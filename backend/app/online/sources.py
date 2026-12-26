"""
Free public sources. Each one returns Found items; what is stored is decided in store.py.

Only official, open ways in are used: news feeds, the GDELT news index and the YouTube Data API.
Nothing is scraped, and a site's robots.txt is followed. The only thing sent out is one of the fixed
TOPICS below: never a story, and nothing that a user typed.
"""

import json
import logging
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from typing import Callable, Dict, List, Optional, Tuple

from ..config import settings

logger = logging.getLogger("online")

TIMEOUT_SECONDS = 12
MAX_BYTES = 3_000_000
AGENT = "kinga-binti-trial"
# How far back a search goes.
MAX_AGE_DAYS = 365

TOPICS: Dict[str, List[str]] = {
    "fgm": ["female genital mutilation", "FGM", "ukeketaji"],
    "child_marriage": ["child marriage", "ndoa za mapema"],
}
# News sites with a public feed for a search.
NEWS = {
    "Capital FM": "https://www.capitalfm.co.ke/news/",
    "KBC": "https://www.kbc.co.ke/",
    "Taifa Leo": "https://taifaleo.nation.co.ke/",
}
GDELT = "https://api.gdeltproject.org/api/v2/doc/doc"
YOUTUBE = "https://www.googleapis.com/youtube/v3/"
YOUTUBE_VIDEOS = 5
YOUTUBE_COMMENTS = 50


class SourceError(RuntimeError):
    """In words that can be shown to the user."""


@dataclass(frozen=True)
class Found:
    source: str
    kind: str
    address: str  # only its fingerprint is stored
    found_in: str
    url: Optional[str]
    text: str
    published_on: Optional[date]
    # Whether the source itself matched the topic, so that a short title need not contain the words.
    searched: bool = False


class _HttpsOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not newurl.startswith("https://"):
            raise urllib.error.URLError("redirected to an address without https")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_opener = urllib.request.build_opener(_HttpsOnly)


def fetch(url: str, headers: Optional[Dict[str, str]] = None, timeout: int = TIMEOUT_SECONDS) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": AGENT, **(headers or {})})
    with _opener.open(request, timeout=timeout) as reply:
        body = reply.read(MAX_BYTES + 1)
    if len(body) > MAX_BYTES:
        raise SourceError("The answer was too large.")
    return body


def _why(exc: Exception) -> str:
    if isinstance(exc, SourceError):
        return str(exc)
    if isinstance(exc, urllib.error.HTTPError):
        if exc.code == 429:
            return "It is asked too often. Please wait a minute."
        return f"It answered with error {exc.code}."
    if isinstance(exc, (urllib.error.URLError, socket.timeout, TimeoutError, ConnectionError)):
        return "It could not be reached."
    return "Its answer could not be read."


def _recent(day: Optional[date]) -> bool:
    return day is None or day >= date.today() - timedelta(days=MAX_AGE_DAYS)


# --- News feeds ----------------------------------------------------------------------------------


def _feed_day(text: Optional[str]) -> Optional[date]:
    try:
        return parsedate_to_datetime(text or "").date()
    except (TypeError, ValueError):
        return None


def parse_feed(body: bytes, site: str) -> List[Found]:
    # Feeds need no document type, and entities in one can be used to fill the memory.
    if b"<!DOCTYPE" in body[:2000].upper() or b"<!ENTITY" in body.upper():
        raise SourceError("Its answer could not be read.")
    items = []
    for item in ET.fromstring(body.strip()).iter("item"):
        get = lambda name: (item.findtext(name) or "").strip()  # noqa: E731
        url = get("link")
        if not url.startswith("https://") or not get("title"):
            continue
        items.append(Found(
            # Title and introduction only. The article stays on its own site.
            "news", "article", url, site, url, f"{get('title')}. {get('description')[:1500]}",
            _feed_day(get("pubDate")),
        ))
    return items


def _rules(base: str) -> urllib.robotparser.RobotFileParser:
    """The site's robots.txt."""
    robots = urllib.robotparser.RobotFileParser()
    try:
        text = fetch(urllib.parse.urljoin(base, "/robots.txt")).decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        if exc.code != 404:
            raise
        text = ""  # no rules
    robots.parse(text.splitlines())
    return robots


def _news_site(site: str, base: str, words: List[str]) -> Tuple[List[Found], Optional[str]]:
    items: List[Found] = []
    try:
        rules = _rules(base)
        for word in words:
            url = f"{base}?{urllib.parse.urlencode({'s': word, 'feed': 'rss2'})}"
            if not rules.can_fetch(AGENT, url):
                return [], f"{site}: Its rules for programs do not allow this search."
            items += parse_feed(fetch(url), site)
    except Exception as exc:
        logger.warning("%s failed: %s", site, type(exc).__name__)
        return items, f"{site}: {_why(exc)}"
    return items, None


def news(topic: str) -> Tuple[List[Found], List[str]]:
    with ThreadPoolExecutor(len(NEWS)) as pool:
        results = list(pool.map(lambda s: _news_site(s[0], s[1], TOPICS[topic]), NEWS.items()))
    found = [item for items, _ in results for item in items if _recent(item.published_on)]
    return found, [problem for _, problem in results if problem]


# --- GDELT ---------------------------------------------------------------------------------------


def parse_gdelt(body: bytes) -> List[Found]:
    try:
        articles = json.loads(body or b"{}").get("articles", [])
    except (ValueError, AttributeError):
        # It explains problems in plain text.
        raise SourceError("It did not accept the search.") from None
    items = []
    for a in articles:
        url, title = a.get("url", ""), a.get("title", "")
        if not url.startswith("https://") or not title:
            continue
        try:
            day = datetime.strptime(a.get("seendate", "")[:8], "%Y%m%d").date()
        except ValueError:
            day = None
        items.append(Found("gdelt", "article", url, a.get("domain", "GDELT"), url, title, day, True))
    return items


def gdelt(topic: str) -> Tuple[List[Found], List[str]]:
    words = " OR ".join(f'"{w}"' for w in TOPICS[topic] if " " in w)
    query = f"({words}) sourcecountry:KE" if " OR " in words else f"{words} sourcecountry:KE"
    params = {"query": query, "mode": "artlist", "format": "json", "maxrecords": 50,
              "timespan": "3months", "sort": "datedesc"}
    # It is free, and often slow.
    return parse_gdelt(fetch(f"{GDELT}?{urllib.parse.urlencode(params)}", timeout=40)), []


# --- YouTube -------------------------------------------------------------------------------------


def _youtube(path: str, **params: object) -> dict:
    # The key is in a header, because addresses end up in logs.
    try:
        return json.loads(fetch(
            f"{YOUTUBE}{path}?{urllib.parse.urlencode(params)}",
            {"X-Goog-Api-Key": settings.YOUTUBE_API_KEY},
        ))
    except urllib.error.HTTPError as exc:
        reason = ""
        try:
            reason = json.loads(exc.read(20_000))["error"]["errors"][0]["reason"]
        except Exception:
            pass
        if reason == "commentsDisabled":
            return {"items": []}
        if reason in ("quotaExceeded", "dailyLimitExceeded"):
            raise SourceError("The free amount for today is used up. Try again tomorrow.") from None
        if exc.code in (400, 401, 403):
            raise SourceError("Google did not accept the key. Check YOUTUBE_API_KEY.") from None
        raise


def parse_comments(reply: dict, video: str, title: str) -> List[Found]:
    items = []
    for thread in reply.get("items", []):
        comment = thread["snippet"]["topLevelComment"]
        about = comment["snippet"]
        # The reply also has the writer's name, picture and channel. They are not read.
        items.append(Found(
            "youtube", "comment", f"youtube:{comment['id']}", title,
            f"https://www.youtube.com/watch?v={video}", about.get("textDisplay", ""),
            datetime.fromisoformat(about["publishedAt"].replace("Z", "+00:00")).date(),
        ))
    return items


def youtube(topic: str) -> Tuple[List[Found], List[str]]:
    if not settings.YOUTUBE_API_KEY:
        raise SourceError("It needs a free key: set YOUTUBE_API_KEY.")
    after = datetime.now(timezone.utc) - timedelta(days=MAX_AGE_DAYS)
    videos = _youtube(
        "search", part="snippet", type="video", regionCode="KE", maxResults=YOUTUBE_VIDEOS,
        q=f"{TOPICS[topic][0]} Kenya", publishedAfter=after.strftime("%Y-%m-%dT%H:%M:%SZ"),
    )
    items: List[Found] = []
    for video in videos.get("items", []):
        key = video["id"]["videoId"]
        reply = _youtube("commentThreads", part="snippet", videoId=key,
                         maxResults=YOUTUBE_COMMENTS, textFormat="plainText")
        items += parse_comments(reply, key, video["snippet"]["title"])
    return items, []


# --- Made-up examples ----------------------------------------------------------------------------

_SAMPLES = [
    ("article", "Example News", "Elders in a made-up village pledge to end female genital mutilation. They say that girls should finish school first."),
    ("article", "Example News", "Made-up county opens a rescue centre for girls who fled child marriage. The centre has 40 beds."),
    ("article", "Habari za Mfano", "Wazee wa kijiji cha mfano wapinga ukeketaji. Wanasema wasichana wasome kwanza."),
    ("comment", "Made-up video about FGM", "FGM must stop. Education is the only way for our girls. @someuser see https://example.org/x"),
    ("comment", "Made-up video about FGM", "This is our culture, FGM made our grandmothers strong and nobody should forbid it"),
    ("comment", "Made-up video about FGM", "Call me on +254 700 000 000 I can tell you more about the cutting season"),
    ("comment", "Made-up video about FGM", "Nice song, who is the singer?"),
    ("comment", "Made-up video about child marriage", "I am 14 and they want to do child marriage to me"),
    ("comment", "Made-up video about child marriage", "Child marriage steals a future. My neighbour's daughter left school last year."),
    ("comment", "Video ya mfano kuhusu ndoa", "Ndoa za mapema ziishe, watoto wetu wasome kwanza"),
]


def sample(topic: str) -> Tuple[List[Found], List[str]]:
    """Made up, and without the internet. Shows every step, also what is taken out or left out."""
    return [
        Found("sample", kind, f"sample:{i}", where, None, text, date.today() - timedelta(days=i * 3))
        for i, (kind, where, text) in enumerate(_SAMPLES)
    ], []


SOURCES: Dict[str, Callable[[str], Tuple[List[Found], List[str]]]] = {
    "sample": sample, "news": news, "gdelt": gdelt, "youtube": youtube,
}
# The next search of a source has to wait this long, so that no site is burdened.
PAUSE_SECONDS = {"news": 30, "gdelt": 10, "youtube": 10}
_last: Dict[str, float] = {}


def collect(source: str, topic: str) -> Tuple[List[Found], List[str]]:
    """The items, and what went wrong with a part of them. Raises SourceError if nothing worked."""
    if source != "sample" and not settings.ONLINE_LIVE:
        raise SourceError("Real sources are switched off.")
    now = time.monotonic()
    if now - _last.get(source, float("-inf")) < PAUSE_SECONDS.get(source, 0):
        raise SourceError("It is asked too often. Please wait a minute.")
    _last[source] = now
    try:
        return SOURCES[source](topic)
    except Exception as exc:
        # Without the address or the reply: only the kind of problem.
        logger.warning("Source %s failed: %s", source, type(exc).__name__)
        raise SourceError(_why(exc)) from None
