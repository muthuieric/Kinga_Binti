#!/usr/bin/env python3
"""
Fills a separate demo database with made-up stories for trying out the app, and empties it again.

    python3 scripts/demo_data.py seed              # add the demo data (safe to repeat)
    python3 scripts/demo_data.py clear --dry-run   # show what clear would delete
    python3 scripts/demo_data.py clear             # delete it

    ./run-dev.sh --demo                            # start the app on the demo database

Everything it adds belongs to one organization with a fixed ID, and clear deletes what belongs to
that organization, including what you add while logged in as a demo user.

It only works on databases whose name ends in _demo or _test, never on the app's own. There, demo
consent events would become part of the signed consent log: every event is signed over the one before
it, so they could not be deleted again without the log of real consents counting as altered.
"""

import argparse
import os
import re
import secrets
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, NamedTuple, Optional, Tuple

ROOT = Path(__file__).resolve().parents[1]
VENV = ROOT / "backend" / "venv"
sys.path.insert(0, str(ROOT / "backend"))

try:
    import psycopg
except ImportError:
    # Started with the system's Python: continue with the one that has the app's packages.
    if Path(sys.prefix) == VENV or not (VENV / "bin" / "python").exists():
        sys.exit("Install the backend's packages first (see 'Start it on your computer' in README.md).")
    os.execv(VENV / "bin" / "python", [str(VENV / "bin" / "python"), *sys.argv])


from app import accounts, database  # noqa: E402
from app.config import settings  # noqa: E402
from app.nlp.classifier import classifier_engine  # noqa: E402
from app.nlp.corpus_generator import MAA_NARRATIVE_TEMPLATES  # noqa: E402
from app.reviews import save_review  # noqa: E402
from app.schemas import NarrativeSubmission, ReviewSubmission  # noqa: E402
from app.security import hash_password  # noqa: E402
from app.setup_database import connect_as_owner, setup_database  # noqa: E402

DEMO_DATABASE = "kingabinti_demo"
_SPACE = uuid.UUID("6f0c1d5e-3b0a-5c57-9a43-de305eed0001")
ORG_ID = str(uuid.uuid5(_SPACE, "organization"))
ORG_SLUG = "demo-seed"  # the web app shows a "Demo data" bar for it, see site-header.tsx
ORG_NAME = "DEMO – made-up data"
SOURCE = "DEMO_SEED (not a real organisation)"
MARK = {
    "English": "DEMO, not a real story: ",
    "Swahili": "DEMO, si simulizi halisi: ",
    "Maa": "DEMO, not a real story: ",
}

# example.org is reserved for examples, so nobody has these addresses.
USERS = {
    "field": ("demo-field@example.org", "Demo field worker", "field_worker"),
    "field2": ("demo-field2@example.org", "Demo field worker 2", "field_worker"),
    "reviewer": ("demo-reviewer@example.org", "Demo reviewer", "reviewer"),
    "reviewer2": ("demo-reviewer2@example.org", "Demo reviewer 2", "reviewer"),
    "coordinator": ("demo-coordinator@example.org", "Demo coordinator", "coordinator"),
    "admin": ("demo-admin@example.org", "Demo admin", "admin"),
}

HARM, FOR, AGAINST, NEUTRAL, UNDECIDED = (
    "harm_reported", "supports_practice", "opposition_or_advocacy", "neutral_or_context", "needs_review",
)
FGM, MARRIAGE, OTHER, NONE, NOT_SURE = "FGM", "Child marriage", "Other", "None", "Not sure"


class Story(NamedTuple):
    key: str  # decides the ID, so keep it when changing a story
    place: str
    language: str
    text: str
    label: str  # chosen by the person who recorded it
    review: Optional[Tuple[str, str]] = None  # label and stance; None: waits for a review
    by: str = "field"
    age_band: str = "26–35"
    gender: str = "Female"
    withdrawn: bool = False


def _maa(number: int, place: str) -> str:
    """The app's own sample sentences. No Maa speaker has checked them, so none are added here."""
    return MAA_NARRATIVE_TEMPLATES[number]["text"].format(location=place)


# Oldest first. The map describes a sub-county from 5 decided reviews on: Narok North and Kajiado
# Central have enough, the others show "Too few stories".
STORIES = [
    Story("nn-1", "Narok North", "English", "A neighbour told us that two girls were taken for circumcision during the school holiday. Their teacher asked where they were.", FGM, (FGM, HARM)),
    Story("kc-1", "Kajiado Central", "Swahili", "Msichana wa darasa la saba aliacha shule kwa sababu wazazi walipanga aolewe mapema.", MARRIAGE, (MARRIAGE, HARM), by="field2"),
    Story("nn-2", "Narok North", "Swahili", "Wazee wa kijiji walikubaliana kupinga ukeketaji na kuwaacha wasichana wamalize shule.", FGM, (FGM, AGAINST), gender="Male", age_band="50+"),
    Story("nn-3", "Narok North", "Maa", _maa(0, "Narok North"), MARRIAGE, (MARRIAGE, HARM), by="field2"),
    Story("kc-2", "Kajiado Central", "English", "The mothers' group meets every month to speak against child marriage and to help girls go back to school.", MARRIAGE, (MARRIAGE, AGAINST)),
    Story("kc-3", "Kajiado Central", "Maa", _maa(2, "Kajiado Central"), FGM, (FGM, AGAINST), by="field2", age_band="36–50"),
    Story("nn-4", "Narok North", "English", "We walked to the market to sell milk, and we talked about the rain and the price of cattle.", NONE, (NONE, NEUTRAL), age_band="18–25"),
    Story("ns-1", "Narok South", "Swahili", "Familia moja ilipokea ng'ombe kama mahari ya binti ambaye bado yuko shuleni.", MARRIAGE, (MARRIAGE, HARM)),
    Story("nn-5", "Narok North", "Swahili", "Mama alisema binti yake alikeketwa mwaka uliopita, na sasa anataka kuwalinda wadogo zake.", FGM, (FGM, HARM), by="field2", age_band="36–50"),
    Story("kw-1", "Kajiado West", "English", "The well near the school is broken, so the girls walk far for water and miss their lessons.", OTHER, (OTHER, NEUTRAL)),
    Story("kc-4", "Kajiado Central", "English", "My cousin was married off when she was fifteen, after the drought killed the cattle.", MARRIAGE, (MARRIAGE, HARM), age_band="18–25"),
    Story("withdrawn-1", "Narok East", "English", "The person who told this made-up story later withdrew consent, so its text is deleted.", NONE, withdrawn=True),
    Story("nn-6", "Narok North", "English", "Her family stopped the cutting ceremony after a talk with the chief. She is in school now.", FGM, (FGM, AGAINST), gender="Male", age_band="36–50"),
    Story("tw-1", "Trans Mara West", "Maa", _maa(1, "Trans Mara West"), FGM, (FGM, HARM), by="field2", age_band="50+"),
    Story("kc-5", "Kajiado Central", "Swahili", "Wakazi walikutana kujadili maji safi, malisho na afya ya mifugo.", NONE, (NONE, NEUTRAL), by="field2", gender="Male"),
    Story("ns-2", "Narok South", "English", "People here say the custom is changing, but nobody wanted to say more about it.", NOT_SURE, (NOT_SURE, UNDECIDED), age_band="50+"),
    Story("ns-4", "Narok South", "English", "An elder said that the cut is part of who we are, and that it should never stop.", FGM, (FGM, FOR), gender="Male", age_band="50+"),
    Story("kc-6", "Kajiado Central", "English", "Some say that a ceremony is planned for December. The speaker did not know which kind.", FGM, (NOT_SURE, UNDECIDED)),
    # Nobody has reviewed the ones below.
    Story("nn-7", "Narok North", "Swahili", "Tulisikia kwamba ngariba atakuja kijijini wakati wa likizo ya Desemba.", FGM),
    Story("ns-3", "Narok South", "Maa", _maa(4, "Narok South"), FGM, by="field2", gender="Male"),
    Story("ke-1", "Kajiado East", "English", "A father told us he refused an offer of cattle for his daughter, because she wants to become a nurse.", MARRIAGE, by="field2", gender="Male", age_band="36–50"),
    Story("kn-1", "Kajiado North", "Swahili", "Shule yetu ina klabu ya wasichana inayofundisha haki za watoto.", OTHER, age_band="18–25"),
    Story("ks-1", "Kajiado South", "English", "The girls' football team won its match, and the whole village came to watch.", NONE, age_band="18–25"),
    Story("te-1", "Trans Mara East", "Swahili", "Msichana alikimbilia kwa shangazi yake ili asiozwe kwa mwanamume mzee.", MARRIAGE, by="field2", age_band="18–25"),
    Story("kw-2", "Kajiado West", "Maa", _maa(6, "Kajiado West"), NONE, by="field2", gender="Male"),
    # Recorded by the reviewer and the coordinator, so somebody else has to review them.
    Story("nw-1", "Narok West", "English", "A teacher noticed that three girls did not come back after the holiday, and visited their homes.", OTHER, by="reviewer"),
    Story("tw-2", "Trans Mara West", "English", "The women said that girls who are not cut are still laughed at by others of their age.", FGM, by="coordinator", age_band="36–50"),
]

# The second reviewer answers the same, except here. None: still waits for the second answer.
SECOND_ANSWERS = {"tw-1": (FGM, FOR), "ns-1": None, "ns-2": None, "kw-1": None, "kc-6": None}

_DEMO_NARRATIVES = "narrative_id IN (SELECT id FROM narratives WHERE org_id = %(org)s)"
_DEMO_USERS = "(SELECT id FROM users WHERE org_id = %(org)s)"
# What belongs to the demo organization, in the order in which it can be deleted.
DEMO_ROWS = {
    "review_answers": _DEMO_NARRATIVES,
    "narrative_reviews": _DEMO_NARRATIVES,
    "narrative_contents": _DEMO_NARRATIVES,
    "narratives": "org_id = %(org)s",
    "consent_events": "org_id = %(org)s",
    "jobs": "org_id = %(org)s",
    "lexicon_terms": f"added_by_user_id IN {_DEMO_USERS}",
    "audit_logs": f"org_id = %(org)s OR actor_user_id IN {_DEMO_USERS}",
    "refresh_tokens": f"user_id IN {_DEMO_USERS}",
    "users": "org_id = %(org)s",
    "organizations": "id = %(org)s",
}
# Triggers refuse deleting from these.
APPEND_ONLY = {
    "consent_events": "consent_events_append_only",
    "audit_logs": "audit_logs_append_only",
}


def check_name(name: str) -> str:
    if not re.fullmatch(r"[a-z0-9_]+_(demo|test)", name):
        raise SystemExit(
            f'Refused, nothing was changed: "{name}" is not a demo database. Its name must end in'
            " _demo or _test, so that this never runs on real stories."
        )
    return name


def count_rows(conn: psycopg.Connection) -> Dict[str, Tuple[int, int]]:
    """Per table: the demo rows, and all others."""
    counts = {}
    for table, condition in DEMO_ROWS.items():
        demo, everything = conn.execute(
            f"SELECT (SELECT count(*) FROM {table} WHERE {condition}), (SELECT count(*) FROM {table})",
            {"org": ORG_ID},
        ).fetchone()
        counts[table] = (demo, everything - demo)
    return counts


def _story_id(story: Story) -> str:
    return str(uuid.uuid5(_SPACE, story.key))


def _add_users(password: str) -> Dict[str, database.User]:
    password_hash = hash_password(password)
    users = {}
    with database.transaction() as conn:
        for key, (email, name, role) in USERS.items():
            accounts.insert_user(
                conn, email=email, password_hash=password_hash, full_name=name, role=role,
                org_id=ORG_ID, must_change_password=False,
            )
            # Also when the user was there before, so that the printed password always works.
            row = conn.execute(
                "UPDATE users SET password_hash = %s WHERE email = %s AND org_id = %s RETURNING id::text",
                (password_hash, email, ORG_ID),
            ).fetchone()
            if not row:
                raise SystemExit(f"{email} belongs to another organization in this database.")
            users[key] = database.User(row["id"], ORG_ID, role, False, None)
    return users


def _add_story(story: Story, users: Dict[str, database.User], recorded_at: datetime) -> None:
    narrative_id = _story_id(story)
    checked = NarrativeSubmission(
        narrative=MARK[story.language] + story.text, language=story.language,
        age_band=story.age_band, gender=story.gender, sub_county=story.place, source_org=SOURCE,
        label=story.label, consent_given=True,
    )
    analysis = classifier_engine.analyze_text(checked.narrative, checked.language)
    with database.transaction() as conn:
        # The log also remembers stories that were withdrawn since.
        if conn.execute(
            "SELECT 1 FROM consent_events WHERE narrative_id = %s", (narrative_id,)
        ).fetchone():
            return
        database.insert_narrative(
            conn, narrative_id,
            checked.model_dump(include={"age_band", "gender", "sub_county", "source_org"}),
            {**analysis, "narrative": checked.narrative, "language": checked.language, "label": checked.label},
            # The pages leave out generated samples, so these have to count as field stories.
            origin=database.FIELD, source="demo_seed", collected_at=recorded_at,
            org_id=ORG_ID, created_by=users[story.by].id,
        )


def _review(narrative_id: str, answer: Tuple[str, str], user: database.User) -> None:
    label, stance = answer
    save_review(narrative_id, ReviewSubmission(label=label, stance=stance), user)


def seed(name: str) -> str:
    """Adds what is missing and returns the new password of the demo users. Needs an open pool."""
    with connect_as_owner(name) as conn:
        conn.execute(
            "INSERT INTO organizations (id, name, slug) VALUES (%s, %s, %s) ON CONFLICT (id) DO NOTHING",
            (ORG_ID, ORG_NAME, ORG_SLUG),
        )
    password = secrets.token_urlsafe(12)
    users = _add_users(password)

    now = datetime.now(timezone.utc)
    for number, story in enumerate(STORIES):
        _add_story(story, users, now - timedelta(days=2 * (len(STORIES) - number), hours=number % 7))
        narrative_id = _story_id(story)
        if story.withdrawn:
            database.delete_narrative_record(narrative_id, users["coordinator"])
        elif story.review:
            # On a repeat, your own reviews stay as they are.
            if database.get_review_status(narrative_id, users["admin"]) == "waiting":
                _review(narrative_id, story.review, users["reviewer"])
            second = SECOND_ANSWERS.get(story.key, story.review)
            if second and database.get_review_status(narrative_id, users["reviewer2"]) == "waiting":
                _review(narrative_id, second, users["reviewer2"])
    return password


def clear(conn: psycopg.Connection) -> Dict[str, int]:
    """Deletes the demo rows, all or nothing, and returns how many per table."""
    deleted = {}
    with conn.transaction():
        conn.execute("SET LOCAL lock_timeout = '10s'")
        for table, trigger in APPEND_ONLY.items():
            # Also keeps others from adding rows until this is done. Undone if anything fails.
            conn.execute(f"ALTER TABLE {table} DISABLE TRIGGER {trigger}")
        check_consent_log(conn)
        for table, condition in DEMO_ROWS.items():
            deleted[table] = conn.execute(
                f"DELETE FROM {table} WHERE {condition}", {"org": ORG_ID}
            ).rowcount
        # Foreign keys are checked at the end otherwise, when the triggers cannot be changed back.
        conn.execute("SET CONSTRAINTS ALL IMMEDIATE")
        for table, trigger in APPEND_ONLY.items():
            conn.execute(f"ALTER TABLE {table} ENABLE TRIGGER {trigger}")
    return deleted


def check_consent_log(conn: psycopg.Connection) -> None:
    """Stops if other consent events were signed over demo ones."""
    if conn.execute(
        """
        SELECT 1 FROM consent_events WHERE org_id IS DISTINCT FROM %(org)s::uuid
          AND id > (SELECT min(id) FROM consent_events WHERE org_id = %(org)s::uuid)
        """,
        {"org": ORG_ID},
    ).fetchone():
        raise SystemExit(
            "Refused, nothing was deleted: consent for other stories was recorded after the demo"
            " data was added. The signed consent log would count as altered without the demo events."
        )


def _print_counts(title: str, counts: Dict[str, Tuple[int, int]]) -> None:
    print(f"\n{title:<22}{'demo':>8}{'other':>8}")
    for table, (demo, other) in counts.items():
        print(f"  {table:<20}{demo:>8}{other:>8}")


def run_seed(name: str) -> None:
    setup_database(name)
    settings.POSTGRES_DB = name
    database.open_pool()
    try:
        password = seed(name)
    finally:
        database.close_pool()
    with connect_as_owner(name) as conn:
        _print_counts(f"Rows in {name}", count_rows(conn))
    print("\nLog in as one of these. They all have the same new password, shown only now:")
    for email, _, role in USERS.values():
        print(f"  {email:<32}{role}")
    print(f"  Password: {password}")
    if name == DEMO_DATABASE:
        print("\nStart the app on this database with: ./run-dev.sh --demo")


def run_clear(name: str, dry_run: bool) -> None:
    with connect_as_owner("postgres") as conn:
        if not conn.execute("SELECT 1 FROM pg_database WHERE datname = %s", (name,)).fetchone():
            print(f"There is no database {name}, so there is nothing to delete.")
            return
    with connect_as_owner(name) as conn:
        if not conn.execute("SELECT to_regclass('narrative_reviews')").fetchone()[0]:
            print(f"{name} does not have the app's tables, so there is nothing to delete.")
            return
        before = count_rows(conn)
        _print_counts("Before", before)
        if dry_run:
            check_consent_log(conn)
            total = sum(demo for demo, _ in before.values())
            print(f"\nDry run, nothing was deleted. clear would delete {total} demo rows.")
            return
        deleted = clear(conn)
        _print_counts("After", count_rows(conn))
    print(f"\nDeleted {sum(deleted.values())} demo rows, {deleted['narratives']} of them stories.")


def main(arguments: Optional[List[str]] = None) -> None:
    parser = argparse.ArgumentParser(
        description="Add made-up stories to a separate demo database, or delete them again."
    )
    commands = parser.add_subparsers(dest="command", required=True)
    for command, text in (("seed", "add the demo data"), ("clear", "delete the demo data")):
        sub = commands.add_parser(command, help=text)
        sub.add_argument("--database", default=DEMO_DATABASE, help=f"default: {DEMO_DATABASE}")
        if command == "clear":
            sub.add_argument("--dry-run", action="store_true", help="only show what would be deleted")
    args = parser.parse_args(arguments)
    name = check_name(args.database)
    try:
        if args.command == "seed":
            run_seed(name)
        else:
            run_clear(name, args.dry_run)
    except (psycopg.Error, database.StorageError) as exc:
        sys.exit(f"Failed: {exc}")


if __name__ == "__main__":
    main()
