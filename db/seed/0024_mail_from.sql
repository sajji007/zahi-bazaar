INSERT INTO platform_settings (key, value) VALUES ('mail.from', '"no-reply@zahi.pk"') ON CONFLICT (key) DO NOTHING;
