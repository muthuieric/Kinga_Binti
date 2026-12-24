"""
Encrypted backup of the SQLite + JSON files. Stop the backend first.

    python -m scripts.backup_legacy --output-dir ~/kinga-binti-backups

Only reads the originals. Asks for a passphrase twice (to encrypt, then to prove that the backup can
be opened). Without that passphrase the backup is useless: store it in a password manager.
"""

import argparse
import hashlib
import json
import shutil
import sqlite3
import subprocess
import tarfile
import tempfile
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from .legacy import read_legacy, read_only

BACKEND = Path(__file__).resolve().parents[1]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def gpg(*args: str, passphrase_file=None) -> None:
    unattended = ["--batch", "--pinentry-mode", "loopback", "--passphrase-file", passphrase_file]
    subprocess.run(
        ["gpg", "--quiet", "--no-symkey-cache", *(unattended if passphrase_file else []), *args],
        check=True,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--sqlite", type=Path, default=BACKEND / "narratives_meta.db")
    parser.add_argument("--json", type=Path, default=BACKEND / "narratives_docs.json")
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--passphrase-file", help="for unattended use; default: ask")
    args = parser.parse_args()

    folder = args.output_dir.expanduser().resolve()
    if BACKEND.parent in [folder, *folder.parents]:
        raise SystemExit("Choose an output folder outside the repository.")
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    target = folder / f"legacy-{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}.tar.gpg"

    # The plaintext copy lives in a private temporary folder and is removed at the end.
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        work = Path(tmp)
        with closing(read_only(args.sqlite)) as src, closing(sqlite3.connect(work / "narratives_meta.db")) as dst:
            src.backup(dst)
        shutil.copyfile(args.json, work / "narratives_docs.json")
        data = read_legacy(work / "narratives_meta.db", work / "narratives_docs.json")
        if data.digest() != read_legacy(args.sqlite, args.json).digest():
            raise SystemExit("The files changed during the backup. Stop the backend and try again.")

        files = ["narratives_meta.db", "narratives_docs.json"]
        manifest = {
            "digest": data.digest(),
            "metadata": len(data.metadata),
            "texts": len(data.docs),
            "sha256": {name: sha256(work / name) for name in files},
        }
        (work / "manifest.json").write_text(json.dumps(manifest, indent=2))
        with tarfile.open(work / "backup.tar", "w") as tar:
            for name in [*files, "manifest.json"]:
                tar.add(work / name, arcname=name)
        gpg("--symmetric", "--cipher-algo", "AES256", "--output", str(target), str(work / "backup.tar"),
            passphrase_file=args.passphrase_file)
        target.chmod(0o600)

        # A backup counts only once it has been opened again and matches.
        gpg("--decrypt", "--output", str(work / "restored.tar"), str(target),
            passphrase_file=args.passphrase_file)
        restored = work / "restored"
        with tarfile.open(work / "restored.tar") as tar:
            tar.extractall(restored, filter="data")
        if any(sha256(restored / n) != h for n, h in manifest["sha256"].items()):
            target.unlink()
            raise SystemExit("The backup did not match after restoring it, so it was removed.")

    print(json.dumps({"backup": str(target), "restore_test": "passed", **manifest}, indent=2))


if __name__ == "__main__":
    main()
