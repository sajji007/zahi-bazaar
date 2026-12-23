-- Phone notifications through the browser (Web Push) and the chat between a customer and a shop.

-- keys the server made for itself, encrypted with DATA_ENCRYPTION_KEY; never part of a backup
CREATE TABLE app_keys (
  name       text PRIMARY KEY,
  value_enc  text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- one row per phone or browser that said yes to notifications
CREATE TABLE push_subscriptions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint   text NOT NULL UNIQUE,
  p256dh     text NOT NULL,
  auth       text NOT NULL,
  fails      integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions(user_id);

-- one conversation per customer and shop
CREATE TABLE chats (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id       uuid NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  customer_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_text       text,
  last_at         timestamptz NOT NULL DEFAULT now(),
  customer_unread integer NOT NULL DEFAULT 0 CHECK (customer_unread >= 0),
  seller_unread   integer NOT NULL DEFAULT 0 CHECK (seller_unread >= 0),
  blocked         boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (seller_id, customer_id)
);
CREATE INDEX chats_customer_idx ON chats(customer_id, last_at DESC);
CREATE INDEX chats_seller_idx ON chats(seller_id, last_at DESC);

CREATE TABLE chat_messages (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chat_id    uuid NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  from_shop  boolean NOT NULL,
  sender_id  uuid REFERENCES users(id) ON DELETE SET NULL,
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_messages_chat_idx ON chat_messages(chat_id, id);
CREATE INDEX chat_messages_sender_idx ON chat_messages(sender_id);
CREATE INDEX chat_messages_product_idx ON chat_messages(product_id);

ALTER TABLE app_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
