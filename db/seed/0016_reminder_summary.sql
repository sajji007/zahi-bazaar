INSERT INTO feature_flags (key, enabled, description, name_en, name_ur, category, allowed_scopes, sort_order) VALUES
 ('order_reminder',  true, 'A shop is reminded when it does not accept an order in time', 'Reminder to accept orders', 'آرڈر قبول کرنے کی یاد دہانی', 'sellers', '{}', 96),
 ('shop_summary',    true, 'Every shop gets the numbers of the day in the evening', 'Daily numbers for shops', 'دکان کا روز کا خلاصہ', 'sellers', '{}', 97),
 ('alert_late_orders', true, 'A shop did not accept an order even after the reminder', 'Orders without an answer', 'بغیر جواب کے آرڈر', 'alerts', '{}', 402),
 ('alert_summary',   true, 'The numbers of the day, once every evening', 'Daily numbers', 'روز کا خلاصہ', 'alerts', '{}', 404)
ON CONFLICT (key) DO NOTHING;
INSERT INTO setting_definitions (key, section, label_en, label_ur, help_en, value_type, constraints, default_value, allowed_scopes, is_public, requires_reauth, requires_app_build, sort_order) VALUES
 ('seller.accept_minutes','seller','Time to accept an order (minutes)','آرڈر قبول کرنے کا وقت','For categories without their own time. The shop is reminded after it, only while it is open. 0 = no reminder.','integer','{"min":0,"max":2880}','1440','{}',false,false,false,90),
 ('marketplace.summary_hour','marketplace','Daily numbers at (hour, 0 to 23)','روز کا خلاصہ کس وقت','The hour in Pakistan time when the numbers of the last 24 hours are sent.','integer','{"min":0,"max":23}','22','{}',false,false,false,95)
ON CONFLICT (key) DO NOTHING;
UPDATE categories SET accept_minutes = 15 WHERE slug = 'food' AND accept_minutes IS NULL;
UPDATE categories SET accept_minutes = 60 WHERE slug IN ('grocery','drinking-water') AND accept_minutes IS NULL;
