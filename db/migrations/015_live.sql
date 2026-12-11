-- v2b part H: a person from the team can take a chat over from Sylvie (admin "Live" tab).
-- Who answers is worked out from these times (shared/live.ts), so nothing has to be reset.
ALTER TABLE conversations
  ADD COLUMN human_requested_at timestamptz,  -- the customer asked for a person
  ADD COLUMN human_joined_at    timestamptz,  -- a team member joined: Sylvie stops answering
  ADD COLUMN human_left_at      timestamptz;  -- handed back to Sylvie

CREATE INDEX conversations_updated_idx ON conversations (updated_at DESC);

-- One row: when /admin was last open (a heartbeat), so "Talk to a person" knows if anyone is there.
CREATE TABLE admin_presence (
  id         int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_seen  timestamptz NOT NULL
);
