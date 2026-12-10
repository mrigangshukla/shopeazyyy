-- Ticket conversations: the customer and the ShopEazyyy team write to each other under a ticket.
-- The ticket's own summary (written by Sylvie when she opened it) stays the first entry.
CREATE TABLE ticket_messages (
  id          bigserial PRIMARY KEY,
  ticket_id   text NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author      text NOT NULL CHECK (author IN ('customer', 'team')),
  body        text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_messages_ticket_idx ON ticket_messages(ticket_id, created_at);
