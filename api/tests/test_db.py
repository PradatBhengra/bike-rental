import psycopg

from app import db


def test_requests_survive_a_database_restart(client):
    assert client.get("/api/v1/bike-types").status_code == 200  # the pool now holds an open connection
    # what a Postgres restart does to every pooled connection
    with psycopg.connect(db.pool.conninfo, autocommit=True) as admin:
        admin.execute("""SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                         WHERE datname = current_database() AND pid <> pg_backend_pid()""")
    assert client.get("/api/v1/bike-types").status_code == 200
