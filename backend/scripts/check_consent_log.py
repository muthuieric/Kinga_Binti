"""
Checks that the signed consent log was not changed:  python -m scripts.check_consent_log

Changes nothing. Note the number of signed events and the last signature somewhere outside this
server: if a later check no longer reaches them, the newest events were removed. Ends with 1 if the
log was altered or cannot be checked.
"""

import argparse
import sys

import psycopg

from app import consent_log
from app.config import settings


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--database", default=settings.POSTGRES_DB)
    args = parser.parse_args()
    with psycopg.connect(
        host=settings.POSTGRES_HOST,
        port=settings.POSTGRES_PORT,
        dbname=args.database,
        user=settings.POSTGRES_APP_USER,
        password=settings.POSTGRES_APP_PASSWORD,
        options="-c default_transaction_read_only=on",
    ) as conn:
        result = consent_log.check(conn)
    for name, value in result.items():
        print(f"{name}: {value}")
    sys.exit(result["status"] in ("altered", "other_key"))


if __name__ == "__main__":
    main()
