import json
import subprocess

from app import db
from app import eval as evaluation


def test_golden_cases_load(client):
    # retrieval answers are JSON lists: sent bare, psycopg would make them a Postgres array and the insert fails
    golden = json.loads(evaluation.GOLDEN.read_text(encoding="utf-8"))
    with db.tx() as conn:
        cases = evaluation._cases(conn, "retrieval")
    assert len(cases) == len(golden["retrieval"]) and isinstance(cases[0]["expected"], list)


def test_git_sha_is_none_where_git_is_missing(monkeypatch):
    # the Docker image has no git; the evaluation must still run and record no commit id
    def no_git(*args, **kwargs):
        raise FileNotFoundError("git")

    monkeypatch.setattr(subprocess, "run", no_git)
    assert evaluation.git_sha() is None
