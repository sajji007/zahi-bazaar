-- Legal review, 30 Dec 2026. Each change only touches the sentence it names, so a text the owner has rewritten stays as he wrote it.

-- Returns: wrong, broken or unsafe goods are not a favour of the shop (Punjab Consumer Protection Act 2005).
UPDATE legal_pages SET version = version + 1, updated_at = now(),
 body_en = replace(body_en, $a$Refunds
When the shop accepts a return, it replaces the item or gives the money back. If you and the shop cannot agree, contact Zahi Bazaar with your order number.$a$,
$b$Wrong, broken, expired or not as shown
Then the shop must exchange it or give the money back, also for food and other goods that otherwise cannot be returned. Tell us as soon as you notice it, with a photo. The days shown on the item do not take away the rights the law gives you.

Changed your mind
This is only possible for items whose page says that they can be returned, within the days shown there.

Refunds
When a return is agreed, the shop exchanges the item or gives the money back. If you and the shop cannot agree, contact Zahi Bazaar with your order number.$b$),
 body_ur = replace(body_ur, $a$رقم کی واپسی
دکان واپسی قبول کرے تو چیز بدل دے گی یا رقم واپس کرے گی۔ بات نہ بنے تو آرڈر نمبر کے ساتھ زاہی بازار سے رابطہ کریں۔$a$,
$b$چیز غلط، ٹوٹی ہوئی، میعاد گزری یا تصویر سے مختلف ہو
تو دکان کو چیز بدلنی ہوگی یا رقم واپس کرنی ہوگی، چاہے وہ کھانا یا ایسی چیز ہو جو عام طور پر واپس نہیں ہوتی۔ پتا چلتے ہی تصویر کے ساتھ بتائیں۔ چیز پر لکھے دن آپ کا کوئی قانونی حق ختم نہیں کرتے۔

ارادہ بدل جائے
تو واپسی صرف ان چیزوں کی ہے جن کے صفحے پر واپسی لکھی ہو، اور انہی دنوں کے اندر۔

رقم کی واپسی
واپسی طے ہو جائے تو دکان چیز بدل دے گی یا رقم واپس کرے گی۔ بات نہ بنے تو آرڈر نمبر کے ساتھ زاہی بازار سے رابطہ کریں۔$b$)
 WHERE slug = 'returns' AND body_en LIKE '%When the shop accepts a return, it replaces the item%';

-- Complaints: Punjab closed the separate consumer courts in 2025; the district courts hear these cases now.
UPDATE legal_pages SET version = version + 1, updated_at = now(),
 body_en = replace(body_en, 'can also go to the District Consumer Council or the Consumer Court under the Punjab Consumer Protection Act 2005.', 'can also go to the court that hears consumer cases in the district, under the Punjab Consumer Protection Act 2005.'),
 body_ur = replace(body_ur, 'پنجاب تحفظ صارف ایکٹ 2005 کے تحت ضلعی کونسل برائے تحفظ صارف یا صارف عدالت بھی جا سکتا ہے۔', 'پنجاب تحفظ صارف ایکٹ 2005 کے تحت ضلع کی اس عدالت میں بھی جا سکتا ہے جو صارفین کے مقدمے سنتی ہے۔')
 WHERE slug = 'complaints' AND body_en LIKE '%District Consumer Council or the Consumer Court%';

-- Deleting an account: three pages now say the same, and the program does it (name and number leave the old orders, the address stays).
UPDATE legal_pages SET version = version + 1, updated_at = now(),
 body_en = replace(body_en, 'The record of past orders and payments, without your name and number, because the accounts and the law need it.', 'The record of past orders and payments, because the accounts and the law need it. Your name and number are taken off it; the delivery address written on the order stays.'),
 body_ur = replace(body_ur, 'پرانے آرڈر اور ادائیگی کا ریکارڈ، آپ کے نام اور نمبر کے بغیر، کیونکہ حساب اور قانون کو اس کی ضرورت ہے۔', 'پرانے آرڈر اور ادائیگی کا ریکارڈ، کیونکہ حساب اور قانون کو اس کی ضرورت ہے۔ اس سے آپ کا نام اور نمبر ہٹا دیا جاتا ہے؛ آرڈر پر لکھا ڈیلیوری کا پتہ رہتا ہے۔')
 WHERE slug = 'account-deletion' AND body_en LIKE '%without your name and number, because%';
UPDATE legal_pages SET version = version + 1, updated_at = now(),
 body_en = replace(body_en, 'After an account is deleted they no longer carry the name and number.', 'After an account is deleted they no longer carry the name and number; the delivery address on the order stays.'),
 body_ur = replace(body_ur, 'اکاؤنٹ حذف ہونے کے بعد ان پر نام اور نمبر نہیں رہتا۔', 'اکاؤنٹ حذف ہونے کے بعد ان پر نام اور نمبر نہیں رہتا؛ آرڈر پر لکھا ڈیلیوری کا پتہ رہتا ہے۔')
 WHERE slug = 'data-retention' AND body_en LIKE '%they no longer carry the name and number.%';
UPDATE legal_pages SET version = version + 1, updated_at = now(),
 body_en = replace(body_en, 'records of past orders stay, including the address written on them.', 'records of past orders stay with the address written on them, but without your name and number.'),
 body_ur = replace(body_ur, 'پرانے آرڈر کا ریکارڈ، اس پر لکھے پتے سمیت، رہتا ہے۔', 'پرانے آرڈر کا ریکارڈ اس پر لکھے پتے کے ساتھ رہتا ہے، مگر آپ کے نام اور نمبر کے بغیر۔')
 WHERE slug = 'privacy' AND body_en LIKE '%records of past orders stay, including the address written on them.%';

-- Terms: the buyer's rights, the receipt and food.
UPDATE legal_pages SET version = version + 1, updated_at = now(),
 body_en = body_en || $b$

Your rights as a buyer
Nothing in these terms takes away a right that the law of Pakistan gives you, such as the Punjab Consumer Protection Act 2005. The shop answers for the goods it sells. Zahi Bazaar answers for its own service, and for the goods of the Zahi Bazaar Official store.

Receipt
Every order has a receipt with the shop's name and address, the date, the goods, the quantity and the price. You can print it or send it from the order page.

Contact
Write to Zahi Bazaar at zahibazaar@gmail.com. How to complain is written on the Complaints page.$b$,
 body_ur = body_ur || $b$

خریدار کے حقوق
ان شرائط سے آپ کا کوئی ایسا حق ختم نہیں ہوتا جو پاکستان کا قانون دیتا ہے، جیسے پنجاب تحفظ صارف ایکٹ 2005۔ دکان اپنے بیچے ہوئے سامان کی ذمہ دار ہے۔ زاہی بازار اپنی سروس اور زاہی بازار آفیشل کے سامان کا ذمہ دار ہے۔

رسید
ہر آرڈر کی رسید ہے جس پر دکان کا نام اور پتہ، تاریخ، سامان، تعداد اور قیمت لکھی ہے۔ آرڈر کے صفحے سے پرنٹ کریں یا بھیجیں۔

رابطہ
زاہی بازار کو zahibazaar@gmail.com پر لکھیں۔ شکایت کا طریقہ شکایات والے صفحے پر ہے۔$b$
 WHERE slug = 'terms' AND body_en NOT LIKE '%Your rights as a buyer%';

-- Shop agreement: food licence, receipt, and what happens with the tax number. A new version means every shop signs again.
UPDATE legal_pages SET version = version + 1, updated_at = now(),
 body_en = replace(replace(body_en, 'Medicine only with the licence the law asks for.', 'Medicine only with the licence the law asks for. A shop that makes, stores or sells food has the licence of the Punjab Food Authority and shows it when Zahi Bazaar asks.'),
   'Goods are handed over against the customer''s code.', 'Goods are handed over against the customer''s code. The receipt of the order shows the shop''s name and address, as the law asks.'),
 body_ur = replace(replace(body_ur, 'دوا صرف قانونی لائسنس کے ساتھ۔', 'دوا صرف قانونی لائسنس کے ساتھ۔ کھانے پینے کی چیز بنانے، رکھنے یا بیچنے والی دکان کے پاس پنجاب فوڈ اتھارٹی کا لائسنس ہو، اور زاہی بازار مانگے تو دکھائے۔'),
   'سامان گاہک کے کوڈ پر دیا جاتا ہے۔', 'سامان گاہک کے کوڈ پر دیا جاتا ہے۔ آرڈر کی رسید پر دکان کا نام اور پتہ لکھا ہوتا ہے، جیسا قانون کہتا ہے۔')
 WHERE slug = 'seller-agreement' AND body_en NOT LIKE '%Punjab Food Authority%';
UPDATE legal_pages SET version = version + 1, updated_at = now(),
 body_en = replace(body_en, 'when Zahi Bazaar asks for it.', 'when Zahi Bazaar asks for it. The law may forbid an online marketplace to serve a shop without a tax number; then the shop is paused until it gives one.'),
 body_ur = replace(body_ur, 'اور جب زاہی بازار مانگے تو اپنا درست این ٹی این (اور ہو تو ایس ٹی آر این) دے گی۔', 'اور جب زاہی بازار مانگے تو اپنا درست این ٹی این (اور ہو تو ایس ٹی آر این) دے گی۔ قانون ٹیکس نمبر کے بغیر دکان کو آن لائن بازار پر آنے سے روک سکتا ہے؛ تب نمبر ملنے تک دکان رکی رہے گی۔')
 WHERE slug = 'seller-agreement' AND body_en LIKE '%when Zahi Bazaar asks for it.%' AND body_en NOT LIKE '%may forbid an online marketplace%';

-- The owner asked for everything to be finished and live (30 Dec 2026): the pages are no longer marked as a draft. He can edit each one in the admin.
UPDATE legal_pages SET is_draft_template = false WHERE is_draft_template AND body_en NOT LIKE 'DRAFT TEMPLATE%' AND length(body_en) > 200;
