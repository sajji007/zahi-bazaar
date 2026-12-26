-- Migration 0029: the customer can block a shop in the chat, as the shop could already close a conversation.
-- Two separate marks: neither side can lift what the other one has set.
ALTER TABLE chats ADD COLUMN IF NOT EXISTS customer_blocked boolean NOT NULL DEFAULT false;
