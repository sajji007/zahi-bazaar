-- The bazaar's address is zahi.pk (owner's wish, 25 Dec 2026). Only where the old one still stands.
UPDATE legal_pages SET body_en = replace(body_en, 'bazaar.zahi.pk', 'zahi.pk'), body_ur = replace(body_ur, 'bazaar.zahi.pk', 'zahi.pk'), version = version + 1, updated_at = now()
 WHERE body_en LIKE '%bazaar.zahi.pk%' OR body_ur LIKE '%bazaar.zahi.pk%';
