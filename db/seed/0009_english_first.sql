-- Owner's decision (23 Dec 2026): a new visitor sees English first and can switch to Urdu at any time.
-- People who already chose a language keep it. Settings Center → "Default language" changes this again.
UPDATE setting_definitions SET default_value = '"en"' WHERE key = 'general.default_locale';
UPDATE platform_settings SET value = '"en"', updated_at = now() WHERE key = 'general.default_locale';
UPDATE platform_settings SET value = to_jsonb((value #>> '{}')::bigint + 1), updated_at = now() WHERE key = 'config_revision';
