-- Being found for general words such as "online shopping" and "online mobile market" (owner's wish, 31 Dec 2026).
-- Real, useful text that every visitor sees, one for each page. The owner edits it: Settings (home and cities), Categories > Badlein.
INSERT INTO feature_flags (key, enabled, description, name_en, name_ur, category, allowed_scopes, sort_order) VALUES
 ('seo_page_text', true, 'A short useful text at the bottom of the home page, the categories and the cities', 'Text at the bottom of pages', 'پیج کے نیچے تحریر', 'seo', '{}', 530),
 ('browse_without_city', true, 'A visitor from Google sees the items before he has chosen a city', 'Show items before a city is chosen', 'شہر چنے بغیر سامان دکھانا', 'seo', '{}', 540)
ON CONFLICT (key) DO NOTHING;

INSERT INTO setting_definitions (key, section, label_en, label_ur, help_en, value_type, constraints, default_value, allowed_scopes, is_public, requires_reauth, requires_app_build, sort_order) VALUES
 ('seo.home_text_en','seo','Text at the bottom of the home page (English)','پہلے پیج کے نیچے تحریر (انگریزی)','The first line of each part is its heading; leave an empty line between parts.','text','{"maxLength":4000}','"Online shopping in Pakistan, from real shops\nZahi Bazaar is an online marketplace, an e-commerce website where real shops sell their own goods. Look through mobiles, electronics, clothes, groceries, food, home items and books in one place, order from your phone and pay in cash when the parcel reaches you.\n\nHow it works\nChoose your city, put items in the cart and place the order. The shop confirms it, packs it and sends it to your door. You can follow the order on the website from start to finish.\n\nPay on delivery\nWith cash on delivery you do not pay online first. The delivery charge is shown before you place the order.\n\nSell online with Zahi Bazaar\nHave a shop? Open it on Zahi Bazaar, add your items from your phone and take orders from your city. We open city by city, so the choice grows as more shops join."','{}',false,false,false,60),
 ('seo.home_text_ur','seo','Text at the bottom of the home page (Urdu)','پہلے پیج کے نیچے تحریر (اردو)','The first line of each part is its heading; leave an empty line between parts.','text','{"maxLength":4000}','"پاکستان میں آن لائن شاپنگ، جانی پہچانی دکانوں سے\nزاہی بازار ایک آن لائن بازار (ای کامرس ویب سائٹ) ہے جہاں اصل دکاندار اپنا سامان بیچتے ہیں۔ موبائل، الیکٹرانکس، کپڑے، کریانہ، کھانا، گھر کا سامان اور کتابیں ایک ہی جگہ دیکھیں، فون سے آرڈر کریں اور سامان ملنے پر نقد پیسے دیں۔\n\nاپنی دکان آن لائن کھولیں\nدکان ہے تو زاہی بازار پر کھولیں، فون سے سامان ڈالیں اور اپنے شہر سے آرڈر لیں۔ ہم شہر بہ شہر کھل رہے ہیں، جیسے جیسے دکانیں آئیں گی سامان بڑھتا جائے گا۔"','{}',false,false,false,70),
 ('seo.city_text_en','seo','Text on the city pages (English)','شہر کے پیج کی تحریر (انگریزی)','{name} becomes the English name, {urdu} the Urdu name of the city.','text','{"maxLength":4000}','"Shop online in {name}\nZahi Bazaar brings the shops of {name} to your phone: groceries, food, mobiles, clothes, electronics and home items. Order online, get it at home and pay in cash when it arrives.\n\nHave a shop in {name}?\nOpen it on Zahi Bazaar, add your items and take orders from people near you."','{}',false,false,false,80),
 ('seo.city_text_ur','seo','Text on the city pages (Urdu)','شہر کے پیج کی تحریر (اردو)','{name} becomes the English name, {urdu} the Urdu name of the city.','text','{"maxLength":4000}','"{urdu} میں آن لائن شاپنگ\nزاہی بازار {urdu} کی دکانیں آپ کے فون پر لاتا ہے: کریانہ، کھانا، موبائل، کپڑے، الیکٹرانکس اور گھر کا سامان۔ آن لائن آرڈر کریں، گھر پر پائیں اور سامان ملنے پر نقد پیسے دیں۔"','{}',false,false,false,90)
ON CONFLICT (key) DO NOTHING;

-- Only where the owner has written nothing yet
UPDATE categories c SET seo_title = v.t, seo_text_en = v.en, seo_text_ur = v.ur FROM (VALUES
 ('grocery', 'Online Grocery Shopping in Pakistan', 'Buy groceries online
Flour, rice, sugar, cooking oil, tea, spices, soap and other everyday items from grocery shops. Fill the cart at home and pay in cash on delivery.

Before you order
Check the weight and the pack size on the item''s page. The delivery charge is shown before you place the order.', 'آن لائن کریانہ
آٹا، چاول، چینی، گھی، چائے، مصالحے، صابن اور روز کا سامان کریانے کی دکانوں سے۔ گھر بیٹھے آرڈر کریں اور سامان ملنے پر نقد پیسے دیں۔'),
 ('drinking-water', 'Drinking Water Home Delivery | Order Online', 'Order drinking water online
Water bottles and cans from water shops in your city, brought to your home or office. Check the size and the price on the item''s page and pay when it arrives.', 'پینے کا پانی گھر پر
اپنے شہر کی دکانوں سے پانی کی بوتلیں اور کین گھر یا دفتر منگوائیں۔ سائز اور قیمت دیکھ کر آرڈر کریں، پیسے ملنے پر دیں۔'),
 ('food', 'Order Food Online | Home Delivery from Local Restaurants', 'Order food online
Burgers, fast food, cakes and home cooking from restaurants and kitchens in your city. Choose, order and pay in cash when the food reaches you.

How long does it take?
Food is made after you order, and the restaurant first confirms the order. You can follow it on the order page.', 'آن لائن کھانا منگوائیں
اپنے شہر کے ریسٹورنٹ اور کچن سے برگر، فاسٹ فوڈ، کیک اور گھر کا کھانا۔ پسند کریں، آرڈر کریں اور کھانا پہنچنے پر نقد پیسے دیں۔'),
 ('mobiles', 'Online Mobile Market in Pakistan | Mobile Phones & Accessories', 'Online mobile market
Mobile phones and accessories from mobile shops, new and used. Compare up to three phones side by side and pay in cash on delivery.

What to check before buying a phone
Look for PTA approval, the warranty, whether the phone is new or used, and the memory. The seller writes these on the item''s page. If something is missing, ask the shop before you order.', 'آن لائن موبائل مارکیٹ
موبائل کی دکانوں سے نئے اور استعمال شدہ فون، چارجر، کور اور ہینڈز فری۔ خریدنے سے پہلے پی ٹی اے منظوری، وارنٹی اور فون کی حالت ضرور دیکھیں۔ پیسے سامان ملنے پر نقد دیں۔'),
 ('electronics', 'Electronics Online Shopping in Pakistan', 'Buy electronics online
Fans, irons, lights, chargers, speakers and other electric goods from electronics shops, with cash on delivery.

What to check
Read the warranty and the brand on the item''s page, and test the item soon after it arrives.', 'آن لائن الیکٹرانکس
پنکھے، استری، لائٹس، چارجر، اسپیکر اور بجلی کا دوسرا سامان دکانوں سے۔ وارنٹی اور برانڈ دیکھ کر آرڈر کریں، پیسے سامان ملنے پر دیں۔'),
 ('fashion', 'Clothes & Fashion Online Shopping in Pakistan', 'Buy clothes online
Clothes, shoes, bags and jewellery for women, men and children from garment shops, with cash on delivery.

Choosing the right size
Check the size, colour and fabric on the item''s page. If you are between two sizes, ask the shop before you order.', 'آن لائن کپڑے اور فیشن
خواتین، مردوں اور بچوں کے کپڑے، جوتے، بیگ اور زیورات دکانوں سے۔ سائز، رنگ اور کپڑا دیکھ کر آرڈر کریں، پیسے سامان ملنے پر نقد دیں۔'),
 ('home-kitchen', 'Home & Kitchen Items Online in Pakistan', 'Home and kitchen items online
Crockery, cookware, storage, bedsheets, decoration and cleaning items for your home, from shops, with cash on delivery. Check the size and the material on the item''s page.', 'گھر اور کچن کا سامان
برتن، ڈبے، چادریں، سجاوٹ اور صفائی کا سامان دکانوں سے منگوائیں۔ سائز اور قسم دیکھ کر آرڈر کریں، پیسے سامان ملنے پر دیں۔'),
 ('health-beauty', 'Beauty & Personal Care Online Shopping in Pakistan', 'Beauty and personal care online
Skin care, hair care, perfume, make-up and daily care items from shops, with cash on delivery. Check the brand and the expiry date when the parcel arrives.', 'بیوٹی اور ذاتی نگہداشت
جلد اور بالوں کی کریم، شیمپو، خوشبو اور میک اپ دکانوں سے۔ برانڈ دیکھ کر آرڈر کریں اور سامان ملنے پر تاریخ ضرور دیکھیں۔'),
 ('baby-kids', 'Baby & Kids Products Online in Pakistan', 'Baby and kids items online
Diapers, baby care, children''s clothes and toys from shops, with cash on delivery. Check the age and the size on the item''s page before you order.', 'بچوں کا سامان
ڈائپر، بے بی کیئر، بچوں کے کپڑے اور کھلونے دکانوں سے۔ عمر اور سائز دیکھ کر آرڈر کریں، پیسے سامان ملنے پر دیں۔'),
 ('books-stationery', 'Books & Stationery Online in Pakistan', 'Books and stationery online
School books, notebooks, pens, art material and office items from book shops, with cash on delivery. Check the class, the board and the edition before you order a course book.', 'کتابیں اور اسٹیشنری
اسکول کی کتابیں، کاپیاں، قلم اور دفتر کا سامان کتابوں کی دکانوں سے۔ کورس کی کتاب منگوانے سے پہلے جماعت، بورڈ اور ایڈیشن دیکھ لیں۔')
) AS v(slug, t, en, ur) WHERE c.slug = v.slug AND c.seo_title IS NULL AND c.seo_text_en IS NULL AND c.seo_text_ur IS NULL;
