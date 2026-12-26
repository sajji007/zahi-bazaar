-- These staff see shops' identity cards, can approve shops and (city manager) pay money, so the password alone is not enough for them any more.
UPDATE roles SET requires_mfa = true WHERE code IN ('city_manager', 'admin_staff');
