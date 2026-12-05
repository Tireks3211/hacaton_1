"""One-time, idempotent import of an existing SQLite database into PostgreSQL."""
from __future__ import annotations
import sys
from pathlib import Path
from sqlalchemy import Integer, create_engine, inspect, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from app.config import settings
from app.models import Base

def migrate(sqlite_path: str) -> None:
    source_path = Path(sqlite_path).expanduser().resolve()
    if not source_path.is_file():
        raise FileNotFoundError(f"SQLite source database not found: {source_path}")
    target_engine = create_engine(settings.database_url, pool_pre_ping=True)
    if target_engine.dialect.name != "postgresql":
        raise RuntimeError("Target DATABASE_URL must point to PostgreSQL")
    source_engine = create_engine(f"sqlite:///{source_path.as_posix()}")
    try:
        source_tables = set(inspect(source_engine).get_table_names())
        Base.metadata.create_all(target_engine)
        copied = {}
        with source_engine.connect() as source, target_engine.begin() as target:
            for table in Base.metadata.sorted_tables:
                if table.name not in source_tables:
                    continue
                source_columns = {c["name"] for c in inspect(source_engine).get_columns(table.name)}
                columns = [c.name for c in table.columns if c.name in source_columns]
                if not columns:
                    continue
                quoted = ", ".join(chr(34) + c + chr(34) for c in columns)
                rows = source.execute(text(f'SELECT {quoted} FROM "{table.name}"')).mappings().all()
                if not rows:
                    copied[table.name] = 0
                    continue
                payload = [{key: row[key] for key in columns} for row in rows]
                result = target.execute(pg_insert(table).values(payload).on_conflict_do_nothing())
                copied[table.name] = result.rowcount or 0
                for column in table.columns:
                    if column.primary_key and isinstance(column.type, Integer) and column.autoincrement in (True, 'auto') and column.name in columns:
                        table_name = table.name.replace("'", "''")
                        column_name = column.name.replace("'", "''")
                        target.execute(text(f"""SELECT setval(pg_get_serial_sequence('{table_name}', '{column_name}'), COALESCE(MAX("{column_name}"), 1), MAX("{column_name}") IS NOT NULL) FROM "{table_name}" """))
        print("SQLite import completed. Rows inserted per table:")
        for name, count in copied.items():
            print(f"  {name}: {count}")
    finally:
        source_engine.dispose()
        target_engine.dispose()

if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python -m app.migrate_sqlite /migration/wms.db")
    migrate(sys.argv[1])
