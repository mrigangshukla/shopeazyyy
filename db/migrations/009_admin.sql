-- Step 8a: the /admin pages. One shared admin password (ADMIN_PASSWORD env var); a correct one
-- opens a 12-hour admin session. Switches live here so they can be flipped without a redeploy.

CREATE TABLE admin_sessions (
  token_hash  text PRIMARY KEY,                 -- SHA-256 of the cookie's random token
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Wrong passwords per IP (hashed): 5 in 15 minutes locks that IP out for 15 minutes.
CREATE TABLE admin_logins (
  id          bigserial PRIMARY KEY,
  ip_hash     text NOT NULL,
  ok          boolean NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_logins_ip_idx ON admin_logins(ip_hash, created_at DESC);

-- Key/value switches. ai: {"force": "groq" | null, "simulateDown": ["gemini"]}
CREATE TABLE settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO settings (key, value) VALUES ('ai', '{"force": null, "simulateDown": []}');

