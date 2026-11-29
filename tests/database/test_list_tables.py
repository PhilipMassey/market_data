import sqlite3
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import patch

from database.list_tables import get_table_counts, get_vm_table_counts, list_tables


def test_get_table_counts_and_output(capsys):
    """
    Verify get_table_counts and list_tables return and format all user tables
    and their row counts for both local and mocked VM databases.
    """
    conn = sqlite3.connect(":memory:")
    cursor = conn.cursor()
    cursor.execute("CREATE TABLE alpha (id INTEGER PRIMARY KEY)")
    cursor.execute("CREATE TABLE beta (id INTEGER PRIMARY KEY)")
    cursor.executemany("INSERT INTO alpha (id) VALUES (?)", [(1,), (2,), (3,)])
    cursor.execute("INSERT INTO beta (id) VALUES (1)")
    conn.commit()

    @contextmanager
    def _get_conn():
        yield conn
        conn.commit()

    counts = get_table_counts(conn_fn=_get_conn)
    assert counts == [("alpha", 3), ("beta", 1)]

    mock_proc = SimpleNamespace(returncode=0, stdout="alpha|3\nbeta|2\n", stderr="")
    with patch("database.list_tables.subprocess.run", return_value=mock_proc):
        vm_counts = get_vm_table_counts()
        assert vm_counts == [("alpha", 3), ("beta", 2)]

        returned = list_tables(conn_fn=_get_conn)
        assert returned == {"local": [("alpha", 3), ("beta", 1)], "vm": [("alpha", 3), ("beta", 2)]}

    captured = capsys.readouterr().out
    assert "Local Database:" in captured
    assert "VM Database" in captured
    assert "alpha" in captured
    assert "beta" in captured
    assert "Total (2 tables)" in captured
    conn.close()
