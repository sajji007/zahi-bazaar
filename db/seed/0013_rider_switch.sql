INSERT INTO feature_flags (key, enabled, description, name_en, name_ur, category, allowed_scopes, sort_order) VALUES
 ('rider_registration', true, 'People can apply to become a Zahi rider', 'Rider applications', 'رائیڈر کی درخواست', 'delivery', '{}', 95),
 ('alert_riders', true, 'Somebody asks to become a rider', 'Rider applications', 'رائیڈر کی درخواست', 'alerts', '{}', 415)
ON CONFLICT (key) DO NOTHING;
