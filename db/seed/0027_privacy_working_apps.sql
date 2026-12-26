-- The privacy page names the shop's and the rider's app as well, as the Play Store asks, and says what the shop's place on the map is used for.
-- Done once; a page that the owner wrote anew (without these sentences) is left alone.
UPDATE legal_pages SET
  body_en = replace(replace(body_en, '(website zahi.pk and the Zahi Bazaar Android app, by Zahi Tech',
    '(website zahi.pk and the Android apps Zahi Bazaar, Zahi Bazaar Seller and Zahi Rider, by Zahi Tech'),
    'it is not sent to us or kept. What you write',
    'it is not sent to us or kept. In the Zahi Bazaar Seller app a shop owner can choose to save the shop''s own place; that place is kept with the shop, so that riders and customers find it. The Zahi Rider app does not read your position. What you write'),
  body_ur = replace(replace(body_ur, '(ویب سائٹ zahi.pk اور اینڈرائیڈ ایپ، زاہی ٹیک', '(ویب سائٹ zahi.pk اور اینڈرائیڈ ایپس Zahi Bazaar، Zahi Bazaar Seller اور Zahi Rider، زاہی ٹیک'),
    'اور نہ محفوظ ہوتی ہے۔ دکان کو', 'اور نہ محفوظ ہوتی ہے۔ دکاندار Zahi Bazaar Seller ایپ میں چاہے تو اپنی دکان کی جگہ محفوظ کر سکتا ہے؛ وہ دکان کے ساتھ محفوظ رہتی ہے تاکہ رائیڈر اور گاہک اسے ڈھونڈ سکیں۔ Zahi Rider ایپ آپ کی لوکیشن نہیں پڑھتی۔ دکان کو'),
  version = version + 1, updated_at = now()
 WHERE slug = 'privacy' AND body_en LIKE '%and the Zahi Bazaar Android app, by Zahi Tech%';
