-- Owner's decisions (23 Dec 2026): an order always needs an account (no guest orders), and customers can write to a shop.
UPDATE feature_flags SET enabled = false, updated_at = now() WHERE key = 'guest_checkout';
UPDATE feature_flags SET enabled = true,  updated_at = now() WHERE key = 'chat';
