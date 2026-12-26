INSERT INTO feature_flags (key, enabled, description, name_en, name_ur, category, allowed_scopes, sort_order) VALUES
 ('alert_mail', true, 'Most of the email plan is used up', 'Email limit', 'ای میل کی حد', 'alerts', '{}', 436)
ON CONFLICT (key) DO NOTHING;
