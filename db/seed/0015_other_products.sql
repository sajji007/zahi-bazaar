-- One last place for things that fit no category (owner's wish, 25 Dec 2026). New categories get order 100, so this one stays at the end.
INSERT INTO categories (slug, name_en, name_ur, returns_allowed, return_window_days, sort_order) VALUES
 ('other-products', 'Other Products', 'دیگر سامان', true, 7, 900)
ON CONFLICT (slug) DO NOTHING;
