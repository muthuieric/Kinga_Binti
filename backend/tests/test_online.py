import io
import json
import urllib.error
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.online import sources, store
from app.online.clean import clean, guess_language, seems_to_be_a_child

client = TestClient(app)


@pytest.fixture(autouse=True)
def no_internet(monkeypatch):
    """Tests never ask a real source."""
    def refuse(*_a, **_k):
        raise AssertionError("a test tried to use the internet")
    monkeypatch.setattr(sources, "fetch", refuse)
    monkeypatch.setattr(settings, "ONLINE_LIVE", False)
    monkeypatch.setattr(settings, "YOUTUBE_API_KEY", "")
    sources._last.clear()


def collect(user, source="sample", topic="fgm"):
    return client.post("/api/online/collect", json={"source": source, "topic": topic}, headers=user["headers"])


def items(user, **params):
    return client.get("/api/online", params=params, headers=user["headers"]).json()


def test_removes_what_leads_to_a_person():
    text = clean("<b>Hi</b> @jane.doe mail a.b@example.org or +254 700 000 000, see https://x.org/u?a=1 &amp; go")
    assert text == "Hi [user] mail [email] or [number], see [link] & go"
    assert clean("In 2024 there were 12,000 girls") == "In 2024 there were 12,000 girls"


@pytest.mark.parametrize("text, child", [
    ("I am 14 and scared", True), ("I'm fifteen", True), ("Nina miaka 13", True), ("niko na miaka 16", True),
    ("I am 41", False), ("I am 18", False), ("She was 14 when it happened", False), ("nina miaka 30", False),
])
def test_notices_a_child_who_writes(text, child):
    assert seems_to_be_a_child(text) is child


def test_guesses_the_language():
    assert guess_language("Ndoa za mapema ziishe, watoto wetu wasome") == "Swahili"
    assert guess_language("The girls should be in school") == "English"
    assert guess_language("???") == "Unknown"


def test_samples_go_through_every_step(make_user):
    admin = make_user("admin")
    first = collect(admin).json()
    assert first == {"found": 10, "saved": 8, "known": 0, "off_topic": 1, "too_short": 0, "maybe_child": 1, "problems": []}
    assert collect(admin).json()["saved"] == 0  # found again, not stored again
    stored = json.dumps(items(admin))
    assert "700 000" not in stored and "someuser" not in stored and "I am 14" not in stored


def test_never_reaches_the_stories(make_user):
    admin = make_user("admin")
    collect(admin)
    assert client.get("/api/narratives", headers=admin["headers"]).json() == []
    assert client.get("/api/stats", headers=admin["headers"]).json()["total_narratives"] == 0
    assert client.get("/api/reviews/queue", headers=admin["headers"]).json()["total"] == 0
    assert client.get("/api/ethics/audit-ledger", headers=admin["headers"]).json()["audit_ledger"] == []


def test_roles(make_user):
    field, reviewer, coordinator = (make_user(r) for r in ("field_worker", "reviewer", "coordinator"))
    assert client.get("/api/online", headers=field["headers"]).status_code == 403
    assert collect(reviewer).status_code == 403
    assert collect(coordinator).status_code == 200
    assert client.post("/api/online/remove-all", headers=reviewer["headers"]).status_code == 403
    # The shared client is always logged in.
    assert TestClient(app).get("/api/online").status_code == 401


def test_reviewer_answers_before_seeing_the_guess(make_user):
    collect(make_user("admin"))
    reviewer = make_user("reviewer")
    item = items(reviewer, reviewed=False)[0]
    assert item["guess"] is None and item["markers"] is None
    answer = {"label": "FGM", "stance": "opposition_or_advocacy"}
    saved = client.post(f"/api/online/{item['id']}/review", json=answer, headers=reviewer["headers"]).json()
    assert saved["guess"] and saved["label"] == "FGM"
    assert len(items(reviewer, reviewed=True)) == 1 and len(items(reviewer, reviewed=False)) == 7
    summary = client.get("/api/online/summary", headers=reviewer["headers"]).json()
    assert (summary["total"], summary["reviewed"], summary["by_stance"]) == (8, 1, {"opposition_or_advocacy": 1})


def test_other_organizations_see_nothing(make_user, owner):
    owner.execute("INSERT INTO organizations (name, slug) VALUES ('Other', 'other')")
    ours, theirs = make_user("admin"), make_user("admin", org="other")
    collect(ours)
    item = items(ours)[0]["id"]
    assert items(theirs) == []
    answer = {"label": "FGM", "stance": "needs_review"}
    assert client.post(f"/api/online/{item}/review", json=answer, headers=theirs["headers"]).status_code == 404
    assert client.post(f"/api/online/{item}/remove", headers=theirs["headers"]).json() == {"removed": 0}
    assert client.post("/api/online/remove-all", headers=theirs["headers"]).json() == {"removed": 0}
    assert len(items(ours)) == 8


def test_deletes_after_the_time_limit_and_on_request(make_user, owner):
    admin = make_user("admin")
    collect(admin)
    first, second = (i["id"] for i in items(admin)[:2])
    owner.execute("UPDATE online_items SET expires_at = now() - interval '1 minute' WHERE id = %s", (first,))
    assert first not in [i["id"] for i in items(admin)]
    assert owner.execute("SELECT count(*) FROM online_items").fetchone()[0] == 7
    assert client.post(f"/api/online/{second}/remove", headers=admin["headers"]).json() == {"removed": 1}
    assert client.post("/api/online/remove-all", headers=admin["headers"]).json() == {"removed": 6}


@pytest.mark.parametrize("source", ["news", "gdelt", "youtube"])
def test_real_sources_are_off_unless_switched_on(make_user, source):
    reply = collect(make_user("admin"), source)
    assert reply.status_code == 502 and "switched off" in reply.json()["detail"]


FEED = b"""<?xml version="1.0"?><rss><channel><title>x</title>
<item><title>FGM in Narok</title><link>https://news.example/1</link><description>&lt;p&gt;Elders&lt;/p&gt;</description>
<pubDate>Wed, 02 Dec 2026 08:12:41 +0000</pubDate></item>
<item><title>Bad link</title><link>javascript:alert(1)</link></item></channel></rss>"""


def test_reads_news(monkeypatch):
    asked = []

    def fetch(url, headers=None):
        asked.append(url)
        return b"User-agent: *\nDisallow: /private" if url.endswith("robots.txt") else FEED
    monkeypatch.setattr(sources, "fetch", fetch)
    monkeypatch.setattr(settings, "ONLINE_LIVE", True)
    monkeypatch.setattr(sources, "_recent", lambda day: True)
    found, problems = sources.collect("news", "fgm")
    assert problems == [] and {f.url for f in found} == {"https://news.example/1"}
    assert found[0].published_on == date(2026, 12, 2)
    with pytest.raises(sources.SourceError, match="too often"):
        sources.collect("news", "fgm")


def test_follows_robots_txt(monkeypatch):
    monkeypatch.setattr(sources, "fetch", lambda url, headers=None: b"User-agent: *\nDisallow: /")
    found, problems = sources.news("fgm")
    assert found == [] and len(problems) == len(sources.NEWS)


def test_refuses_feeds_with_entities():
    with pytest.raises(sources.SourceError):
        sources.parse_feed(b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><rss/>', "x")


def test_reads_gdelt():
    body = json.dumps({"articles": [{"url": "https://a.example/1", "title": "Girls flee", "domain": "a.example", "seendate": "20261201T101500Z"}]})
    item, = sources.parse_gdelt(body.encode())
    assert (item.found_in, item.published_on) == ("a.example", date(2026, 12, 1))
    assert sources.parse_gdelt(b"{}") == []
    with pytest.raises(sources.SourceError):
        sources.parse_gdelt(b"Your query was too short")


def test_youtube_keeps_nothing_about_the_writer(make_user, monkeypatch):
    calls = []

    def fetch(url, headers=None):
        calls.append((url, headers))
        if "/search?" in url:
            return json.dumps({"items": [{"id": {"videoId": "vid"}, "snippet": {"title": "A video"}}]}).encode()
        return json.dumps({"items": [{"snippet": {"topLevelComment": {"id": "secret-comment-id", "snippet": {
            "textDisplay": "FGM must end", "authorDisplayName": "Jane Writer", "authorChannelUrl": "http://yt/jane",
            "publishedAt": "2026-12-01T10:00:00Z"}}}}]}).encode()
    monkeypatch.setattr(sources, "fetch", fetch)
    monkeypatch.setattr(settings, "ONLINE_LIVE", True)
    monkeypatch.setattr(settings, "YOUTUBE_API_KEY", "the-key")
    admin = make_user("admin")
    assert collect(admin, "youtube").json()["saved"] == 1
    stored = json.dumps(items(admin))
    assert "FGM must end" in stored and not any(x in stored for x in ("Jane", "jane", "secret-comment-id"))
    assert all("the-key" not in url for url, _ in calls)


@pytest.mark.parametrize("reason, words", [("quotaExceeded", "used up"), ("keyInvalid", "did not accept the key")])
def test_explains_youtube_problems(make_user, monkeypatch, reason, words):
    def fetch(url, headers=None):
        body = io.BytesIO(json.dumps({"error": {"errors": [{"reason": reason}]}}).encode())
        raise urllib.error.HTTPError(url, 403, "x", {}, body)
    monkeypatch.setattr(sources, "fetch", fetch)
    monkeypatch.setattr(settings, "ONLINE_LIVE", True)
    monkeypatch.setattr(settings, "YOUTUBE_API_KEY", "the-key")
    reply = collect(make_user("admin"), "youtube")
    assert reply.status_code == 502 and words in reply.json()["detail"] and "the-key" not in reply.text


def test_audit_log_has_no_text(make_user, owner):
    collect(make_user("admin"))
    details = str(owner.execute("SELECT details FROM audit_logs WHERE action = 'online.collect'").fetchall())
    assert "'saved': 8" in details and "Elders" not in details
    assert store.KEEP_DAYS == 30
