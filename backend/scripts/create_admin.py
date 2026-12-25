"""
Creates an admin account, e.g. the first one.

    python -m scripts.create_admin [--org default]

Asks for the email, name and password, or reads ADMIN_EMAIL, ADMIN_FULL_NAME and ADMIN_PASSWORD.
"""

import argparse
import getpass
import os

from pydantic import BaseModel, ValidationError

from app import accounts, database
from app.routers.auth import Email, FullName, NewPassword
from app.security import hash_password, is_easy_password


class Admin(BaseModel):
    email: Email
    full_name: FullName
    password: NewPassword


def create_admin(admin: Admin, org_slug: str) -> str:
    password_hash = hash_password(admin.password)
    with database.transaction() as conn:
        org = conn.execute(
            "SELECT id::text FROM organizations WHERE slug = %s", (org_slug,)
        ).fetchone()
        if not org:
            raise SystemExit(f"There is no organization '{org_slug}'.")
        user_id = accounts.insert_user(
            conn, email=admin.email, password_hash=password_hash, full_name=admin.full_name,
            role="admin", org_id=org["id"], must_change_password=False,
        )
        if not user_id:
            raise SystemExit(f"{admin.email} already has an account. Nothing was changed.")
        database.audit(
            conn, "admin_created_from_command_line", org_id=org["id"],
            resource_type="user", resource_id=user_id,
        )
    return user_id


def _ask_password() -> str:
    password = getpass.getpass("Password (at least 12 characters): ")
    if password != getpass.getpass("Repeat the password: "):
        raise SystemExit("The passwords differ.")
    return password


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--org", default="default", help="organization slug (default: default)")
    args = parser.parse_args()
    try:
        admin = Admin(
            email=os.getenv("ADMIN_EMAIL") or input("Email: "),
            full_name=os.getenv("ADMIN_FULL_NAME") or input("Full name: "),
            password=os.getenv("ADMIN_PASSWORD") or _ask_password(),
        )
    except ValidationError as exc:
        # Without the values: one of them is the password.
        raise SystemExit("\n".join(f"{e['loc'][0]}: {e['msg']}" for e in exc.errors()))
    if is_easy_password(admin.password, admin.email, admin.full_name):
        raise SystemExit("password: too easy to guess. Use a few words that do not belong together.")
    database.open_pool()
    try:
        create_admin(admin, args.org)
    finally:
        database.close_pool()
    print(f"Admin {admin.email} created in '{args.org}'.")


if __name__ == "__main__":
    main()
