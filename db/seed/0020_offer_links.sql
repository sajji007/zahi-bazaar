-- These switches only add something to another feature; switching that one off needs no second question.
UPDATE feature_flags SET depends_on = '{}' WHERE key IN ('price_alerts','money_back_promise','collect_coupons','upcoming_sales');

-- What the new features mean for people's data and money, added to the texts the owner has not rewritten.
UPDATE legal_pages SET version = version + 1, updated_at = now(),
 body_en = body_en || $t$

Offers, follows and messages
When you follow a shop, save an item or ask to be reminded of a sale, we keep that to send you the message you asked for. You can switch these messages off under Account. A shop sees how many follow it, not who.

Bring a friend
If this is switched on, we note who invited whom, only to give the reward.

Papers of shops
A shop that applies sends photos of the owner's identity card and signs an agreement. Only the owner of the shop and the people of Zahi Bazaar who check shops can open them. Old and rejected photos are deleted, see Data Retention. Where the tax law asks for it, we give the tax department the shop's name, address, tax number and sales.$t$,
 body_ur = CASE WHEN body_ur IS NULL THEN NULL ELSE body_ur || $t$

آفر، فالو اور پیغامات
جب آپ کسی دکان کو فالو کرتے ہیں، چیز محفوظ کرتے ہیں یا سیل کی یاد دہانی مانگتے ہیں تو ہم یہ صرف اس لیے رکھتے ہیں کہ آپ کو وہی پیغام بھیج سکیں۔ یہ پیغامات اکاؤنٹ میں بند کیے جا سکتے ہیں۔ دکان کو صرف تعداد نظر آتی ہے، نام نہیں۔

دوست کو لائیں
یہ سہولت کھلی ہو تو ہم صرف انعام دینے کے لیے لکھتے ہیں کہ کس نے کس کو بلایا۔

دکانوں کے کاغذ
درخواست دینے والی دکان مالک کے شناختی کارڈ کی تصویر دیتی ہے اور معاہدے پر دستخط کرتی ہے۔ انہیں صرف دکان کا مالک اور زاہی بازار کے جانچ کرنے والے لوگ کھول سکتے ہیں۔ پرانی اور مسترد تصویریں مٹا دی جاتی ہیں۔ جہاں ٹیکس کا قانون کہے، ہم ٹیکس کے محکمے کو دکان کا نام، پتہ، ٹیکس نمبر اور فروخت بتاتے ہیں۔$t$ END
 WHERE slug = 'privacy' AND is_draft_template AND body_en NOT LIKE '%Papers of shops%';
UPDATE legal_pages SET version = version + 1, updated_at = now(),
 body_en = body_en || $t$

Coupons, deals and rewards
A coupon counts for the shop, the amount and the time written on it. Coupons, coins and rewards have no cash value. When an order is cancelled or returned, what was given for it is taken back and what you spent on it comes back to you. Rewards taken with false accounts are cancelled.$t$,
 body_ur = CASE WHEN body_ur IS NULL THEN NULL ELSE body_ur || $t$

کوپن، ڈیل اور انعام
کوپن اسی دکان، رقم اور وقت کے لیے ہے جو اس پر لکھا ہے۔ کوپن، کوائن اور انعام کے بدلے نقد نہیں ملتا۔ آرڈر منسوخ یا واپس ہو تو اس پر ملا انعام واپس ہو جاتا ہے اور اس پر لگا کوپن یا کوائن آپ کو لوٹ آتا ہے۔ جھوٹے اکاؤنٹ سے لیا انعام ختم کر دیا جاتا ہے۔$t$ END
 WHERE slug = 'terms' AND is_draft_template AND body_en NOT LIKE '%Coupons, deals and rewards%';
