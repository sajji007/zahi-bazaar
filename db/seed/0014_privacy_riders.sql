-- Riders and shop owners give identity card photos: the privacy page says so. Only added once.
UPDATE legal_pages SET
  body_en = body_en || E'\n\nIf you open a shop or apply to become a rider, we also ask for photos of your identity card. Only the owner of Zahi Bazaar and the staff who check applications can see them. They are used to confirm who you are and are not shown to customers or shops. A rider''s photos are removed when the account is deleted.',
  body_ur = body_ur || E'\n\nاگر آپ دکان کھولیں یا رائیڈر بننے کی درخواست دیں تو ہم شناختی کارڈ کی تصویریں بھی مانگتے ہیں۔ یہ صرف زاہی بازار کے مالک اور درخواست دیکھنے والا عملہ دیکھ سکتا ہے۔ یہ آپ کی پہچان کی تصدیق کے لیے ہیں، گاہک یا دکان کو نہیں دکھائی جاتیں۔ رائیڈر کا اکاؤنٹ حذف ہونے پر اس کی تصویریں بھی ہٹا دی جاتی ہیں۔',
  version = version + 1, updated_at = now()
 WHERE slug = 'privacy' AND body_en NOT LIKE '%apply to become a rider%';
