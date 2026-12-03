# Security Policy

## Architectural Security Controls

1. **One-Time Expiring Invite Tokens**: Invite tokens are generated with 256 bits of cryptographic entropy (`crypto.randomBytes(32)`) and stored exclusively as `SHA-256` digests. Plaintext URLs are only returned once at creation or explicit admin rotation.
2. **Two-Phase Session Binding**: Redeeming an invite atomically marks the invite as used (blocking replay from other browsers/devices with HTTP `410`) and issues a single-session `HttpOnly; SameSite=Lax` cookie scoped to the session deadline.
3. **IDOR Prevention**: Candidate endpoints derive `session_id` solely from the authenticated candidate session cookie, never from request parameters.
4. **Archive Safety (No Server-Side Execution)**: Uploaded candidate archives are never executed on the server. Extraction validates every entry against Zip Slip path traversal, uncompressed size limits (100 MB), and file count limits (2,000 files).
5. **Privacy & Data Retention**: Recording segments and code archives are served only to authenticated admins via private routes. Admins can purge individual session media immediately or clean up expired sessions by retention policy.

## Deployment Checklist

- Always serve behind HTTPS in production and set `COOKIE_SECURE=true`.
- Do not commit `.env` files or API keys.
- Periodically review `audit_logs` and run retention cleanup for candidate recordings.
