import os
import subprocess
from typing import List, Tuple

from database.sqlite_connection import SQLITE_DB_PATH, get_sqlite_conn

VM_SSH_HOST = os.environ.get("MARKET_DATA_VM_HOST", "market-data-vm.us-west1-b.market-data-vm-pm2026")
VM_DB_PATH = os.environ.get("MARKET_DATA_VM_DB_PATH", "~/projects/.data/market_data.db")


def get_table_counts(conn_fn=None) -> List[Tuple[str, int]]:
    """
    Queries the local SQLite database for all user tables and returns a list of
    (table_name, row_count) tuples sorted alphabetically by table name.
    """
    _get_conn = conn_fn or get_sqlite_conn

    with _get_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT name
            FROM sqlite_master
            WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
            ORDER BY name ASC
        """)
        table_names = [row[0] for row in cursor.fetchall()]

        results = []
        for table_name in table_names:
            escaped_name = table_name.replace('"', '""')
            cursor.execute(f'SELECT COUNT(*) FROM "{escaped_name}"')
            count = int(cursor.fetchone()[0])
            results.append((table_name, count))

    return results


def get_vm_table_counts(
    ssh_host: str = VM_SSH_HOST,
    remote_db: str = VM_DB_PATH,
) -> List[Tuple[str, int]]:
    """
    Runs the same table-and-count query against the Google VM SQLite database over SSH.
    """
    remote_script = f"""
import os, sqlite3
db = os.path.expanduser({remote_db!r})
conn = sqlite3.connect(db)
cur = conn.cursor()
tables = [
    r[0] for r in cur.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC"
    ).fetchall()
]
for t in tables:
    escaped = t.replace('"', '""')
    count = cur.execute(f'SELECT COUNT(*) FROM "{{escaped}}"').fetchone()[0]
    print(f"{{t}}|{{count}}")
conn.close()
"""

    proc = subprocess.run(
        ["ssh", ssh_host, "python3", "-"],
        input=remote_script,
        capture_output=True,
        text=True,
        timeout=30,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or f"SSH exited with code {proc.returncode}")

    results = []
    for line in proc.stdout.strip().splitlines():
        if "|" in line:
            name, count_str = line.rsplit("|", 1)
            results.append((name, int(count_str)))
    return results


def _print_table_counts(label: str, table_counts: List[Tuple[str, int]]) -> None:
    """Formats and prints a table of (table_name, row_count) with a total row."""
    print(label)
    print("=" * 46)
    print(f"{'Table':<30} {'Records':>14}")
    print("-" * 46)

    total_records = 0
    for table_name, count in table_counts:
        print(f"{table_name:<30} {count:>14,}")
        total_records += count

    print("=" * 46)
    print(f"{'Total (' + str(len(table_counts)) + ' tables)':<30} {total_records:>14,}")


def list_tables(conn_fn=None, include_vm: bool = True) -> dict:
    """
    Prints all tables and total record counts for the local database and (by default)
    the Google VM database.
    """
    local_counts = get_table_counts(conn_fn=conn_fn)
    _print_table_counts(f"Local Database: {SQLITE_DB_PATH}", local_counts)

    vm_counts = None
    if include_vm:
        print()
        try:
            vm_counts = get_vm_table_counts()
            _print_table_counts(f"VM Database ({VM_SSH_HOST}): {VM_DB_PATH}", vm_counts)
        except Exception as exc:
            print(f"VM Database ({VM_SSH_HOST}): Error querying VM DB: {exc}")

    return {"local": local_counts, "vm": vm_counts}


if __name__ == "__main__":
    list_tables()
