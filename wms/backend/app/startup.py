"""Container startup: migrate optional SQLite file, seed missing reference data, then serve API."""
import os
from pathlib import Path

from app.database import engine, session_local
from app.models import Base, AppState
from app.seed import seed_all


def main() -> None:
    migration_path = os.getenv("SQLITE_MIGRATION_PATH", "").strip()
    if migration_path and Path(migration_path).is_file():
        from app.migrate_sqlite import migrate
        migrate(migration_path)

    Base.metadata.create_all(bind=engine)
    db = session_local()
    try:
        seed_all(db)
        if db.get(AppState, 1) is None:
            db.add(AppState(id=1, version=1))
            db.commit()
    finally:
        db.close()


if __name__ == "__main__":
    main()
