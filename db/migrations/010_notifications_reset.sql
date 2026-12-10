-- Step 8b: the notification bell, and forgotten passwords handled through a ticket.

-- In-app notifications (there is no email). Today: a reply from the team on a ticket.
CREATE TABLE notifications (
  id          bigserial PRIMARY KEY,
  user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        text NOT NULL,                -- 'ticket_reply'
  title       text NOT NULL,
  link        text,
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications(user_id, created_at DESC);

-- Forgotten password: Sylvie opens a 'password_reset' ticket for someone who can't sign in. They
-- get its number and a private PIN (only its hash is kept) and open it at /tickets/lookup. The
-- admin checks the username and email they gave and sets a temporary password.
ALTER TABLE tickets
  ADD COLUMN kind           text NOT NULL DEFAULT 'support',  -- 'support' | 'password_reset'
  ADD COLUMN pin_hash       text,
  ADD COLUMN reset_username text,
  ADD COLUMN reset_email    text,
  ADD COLUMN ip_hash        text;                             -- limits how many one visitor opens
CREATE INDEX tickets_ip_idx ON tickets(ip_hash, created_at) WHERE ip_hash IS NOT NULL;
