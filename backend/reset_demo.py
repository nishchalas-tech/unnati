"""Reset the demo database to its seeded state (development helper).

Usage:  python reset_demo.py
Safe to run while the API is up; every table is recreated from scratch.

The current database is copied to data/backups/unnati-<timestamp>.db first, so a
reset never destroys a state you wanted to look at again.
"""
import shutil
from datetime import datetime
from pathlib import Path

from app.database import SessionLocal, engine
from app.models import Base
from app.seed import seed


DATA_DIR = Path(__file__).resolve().parent / "data"
DB_FILE = DATA_DIR / "unnati.db"


def backup() -> None:
    if not DB_FILE.exists():
        return
    backups = DATA_DIR / "backups"
    backups.mkdir(exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    target = backups / f"unnati-{stamp}.db"
    shutil.copy2(DB_FILE, target)
    print(f"Backup written: {target}")
    keep = sorted(backups.glob("unnati-*.db"))[:-10]
    for old in keep:  # keep the last 10 only
        old.unlink(missing_ok=True)


def main():
    backup()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed(db)
        print("Demo data reset.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
