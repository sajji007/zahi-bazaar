INSERT INTO feature_flags (key, enabled, description, name_en, name_ur, category, allowed_scopes, sort_order) VALUES
 ('google_login', true, 'Customers and shop owners can log in with their Google account (needs the Google keys on the server)', 'Log in with Google', 'گوگل سے لاگ اِن', 'accounts', '{}', 211)
ON CONFLICT (key) DO NOTHING;
UPDATE legal_pages SET version = version + 1, updated_at = now(),
 body_en = body_en || $t$

Log in with Google
If you choose this, Google tells us your name, your email address and a number that stands for your Google account. We do not see your Google password and cannot read your mail. We use this only to log you in.$t$,
 body_ur = CASE WHEN body_ur IS NULL THEN NULL ELSE body_ur || $t$

گوگل سے لاگ اِن
آپ یہ چنیں تو گوگل ہمیں آپ کا نام، ای میل اور آپ کے گوگل اکاؤنٹ کا ایک نمبر بتاتا ہے۔ آپ کا گوگل پاس ورڈ ہمیں نظر نہیں آتا اور ہم آپ کی ای میلیں نہیں پڑھ سکتے۔ یہ صرف لاگ اِن کے لیے ہے۔$t$ END
 WHERE slug = 'privacy' AND is_draft_template AND body_en NOT LIKE '%Log in with Google%';
