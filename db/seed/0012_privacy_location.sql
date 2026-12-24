-- The app and website now have a "My location" button, and people chat with shops: the privacy page has to say so. Only this one sentence is changed, and only where it still stands.
UPDATE legal_pages SET
  body_en = replace(body_en, 'It does not read your contacts, messages, photos or location.', 'It does not read your contacts, messages or photos. If you tap "My location", your position is used once on your own phone to pick the nearest city and area; it is not sent to us or kept. What you write to a shop in the chat is kept with us so that you and the shop can read it.'),
  body_ur = replace(body_ur, 'یہ آپ کے رابطے، پیغامات، تصویریں یا لوکیشن نہیں پڑھتی۔', 'یہ آپ کے رابطے، پیغامات یا تصویریں نہیں پڑھتی۔ آپ "میری لوکیشن" دبائیں تو لوکیشن صرف ایک بار آپ ہی کے فون پر قریبی شہر اور علاقہ چننے کے لیے استعمال ہوتی ہے؛ وہ ہمیں نہیں بھیجی جاتی اور نہ محفوظ ہوتی ہے۔ دکان کو چیٹ میں لکھی بات ہمارے پاس محفوظ رہتی ہے تاکہ آپ اور دکان اسے پڑھ سکیں۔'),
  version = version + 1, updated_at = now()
 WHERE slug = 'privacy' AND body_en LIKE '%It does not read your contacts, messages, photos or location.%';
