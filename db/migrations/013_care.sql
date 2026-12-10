-- v2 part C: replies to a customer who seemed upset (shared/upset.ts), for the admin analytics.
ALTER TABLE chat_turns ADD COLUMN upset boolean NOT NULL DEFAULT false;
