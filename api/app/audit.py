def _no_secrets(row: dict | None) -> dict | None:
    # callers pass whole rows; a password hash must never be copied into a log that admins can read
    return {k: v for k, v in row.items() if k != "password_hash"} if row else row


def record(conn, actor_id: int | None, action: str, entity: str, entity_id: int | None, *, before: dict | None = None,
           after: dict | None = None, reason: str | None = None, ip: str | None = None) -> None:
    conn.execute(
        """INSERT INTO audit_log (actor_id, action, entity, entity_id, before, after, reason, ip)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
        (actor_id, action, entity, entity_id, _no_secrets(before), _no_secrets(after), reason, ip),
    )
