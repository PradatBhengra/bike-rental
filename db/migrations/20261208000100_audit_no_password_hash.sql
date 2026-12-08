-- migrate:up
-- Admin edits to a user used to copy the whole row, password hash included, into the audit log. New entries leave it
-- out (api/app/audit.py); this removes it from the entries already written.
UPDATE audit_log
SET before = before - 'password_hash', after = after - 'password_hash'
WHERE before ? 'password_hash' OR after ? 'password_hash';

-- migrate:down
-- Nothing to undo: the removed hashes are still in app_user, and the log should never hold them again.
