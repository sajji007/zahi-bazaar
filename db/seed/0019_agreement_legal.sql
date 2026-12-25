INSERT INTO feature_flags (key, enabled, description, name_en, name_ur, category, allowed_scopes, sort_order) VALUES
 ('seller_agreement', true, 'A new shop signs the agreement before it can be approved', 'Shop agreement', 'دکان کا معاہدہ', 'sellers', '{}', 230),
 ('require_ntn', false, 'A shop can only be approved with its tax number (NTN)', 'Tax number needed', 'ٹیکس نمبر لازمی', 'sellers', '{}', 231),
 ('clean_documents', true, 'Old identity papers are deleted', 'Delete old papers', 'پرانے کاغذ مٹانا', 'sellers', '{}', 232)
ON CONFLICT (key) DO NOTHING;
INSERT INTO setting_definitions (key, section, label_en, label_ur, help_en, value_type, constraints, default_value, allowed_scopes, is_public, requires_reauth, requires_app_build, sort_order) VALUES
 ('legal.operator_name','general','Your name in the agreement','معاہدے میں آپ کا نام','The person or business that runs Zahi Bazaar, as on the identity card or tax papers.','text','{"maxLength":120}','"Zahi Tech (Zahi Bazaar)"','{}',false,false,false,320),
 ('legal.operator_address','general','Your address in the agreement','معاہدے میں آپ کا پتہ','Printed on the agreement.','text','{"maxLength":200}','"Khairpur Tamewali, Bahawalpur, Punjab, Pakistan"','{}',false,false,false,321),
 ('legal.operator_ntn','general','Your tax number (NTN)','آپ کا این ٹی این','Printed on the agreement and the monthly tax list. Empty = not printed.','text','{"maxLength":30}','""','{}',false,false,false,322),
 ('seller.docs_keep_days','seller','Days papers of a rejected or removed shop are kept','مسترد دکان کے کاغذ کتنے دن','After that the photos of the identity card are deleted.','integer','{"min":7,"max":3650}','90','{}',false,false,false,323)
ON CONFLICT (key) DO NOTHING;

-- Texts for the pages that only had a placeholder. Never touches a text the owner has written (version > 1).
UPDATE legal_pages l SET body_en = t.en, body_ur = t.ur, version = version + 1, updated_at = now() FROM (VALUES
('seller-agreement', $en$1. What this is
This is the agreement between Zahi Bazaar and the shop named above. Zahi Bazaar is a marketplace: it shows the shop's goods, passes on the orders and helps with delivery and complaints. The goods are sold by the shop, not by Zahi Bazaar.

2. Who may sign
The person who signs is the owner of the shop or is allowed to sign for it, is at least 18 years old, and has given his or her own true name, address, mobile number and identity card.

3. Honest goods
The shop shows its goods as they are: true photos, the right price, new or used, and the warranty it really gives. A used, repaired or non PTA-approved item must be called that. Copies must not be sold as the original brand.

4. What may not be sold
Nothing that the law of Pakistan forbids: weapons, drugs, alcohol, stolen or smuggled goods, fake brands, expired food or medicine, and everything in the Prohibited Products Policy. Medicine only with the licence the law asks for.

5. Orders
The shop answers every order in the time shown for its category, keeps its stock right, packs the goods well and delivers what was ordered at the price shown. If it cannot deliver, it says so at once.

6. Delivery and the code
Goods are handed over against the customer's code. The shop never asks for the code before the customer has the goods in hand.

7. Returns
The shop follows the Return and Refund Policy. When goods are wrong, broken or not as shown, it exchanges them or gives the money back. When the shop and the customer cannot agree, Zahi Bazaar decides after hearing both.

8. Commission and money
Zahi Bazaar takes a commission from each delivered order. The rate on the day of signing stands above; a change is announced before it counts, and never touches old orders. When the shop collects the cash itself, it owes the commission; when Zahi Bazaar collects it, the shop is paid the rest. Both can see every amount in the account of the shop. Coupons and deals the shop makes are paid by the shop.

9. Tax
The shop is responsible for its own taxes and gives its true NTN (and STRN if it has one). Zahi Bazaar may have to deduct tax from payments and give the tax department the shop's name, address, tax number and sales, when the law asks for it.

10. Customers' data
The name, number and address of a customer are only for that order. The shop does not sell them, share them or use them for other advertising.

11. The shop's papers and pictures
Zahi Bazaar keeps the identity papers privately, to check the shop and for disputes. The shop allows Zahi Bazaar to show its name, logo and photos in the marketplace and its advertising. The shop has the right to use the pictures it uploads.

12. Pausing and ending
Zahi Bazaar can hide goods or pause a shop that breaks this agreement, cheats customers or does not pay the commission. It gives the reason, and the shop can appeal in the app. Either side can end this agreement at any time; open orders are finished and all money owed is settled.

13. Responsibility
The shop answers for its goods and for what it tells customers. If someone has a claim because of the shop's goods, the shop settles it.

14. Changes
A new version is shown in the app before it counts. The shop goes on selling after signing the new version.

15. Law and disputes
Both sides first try to agree by talking. The law of Pakistan applies. The courts for the place of Zahi Bazaar's office are responsible, unless the law says otherwise.

16. Signature
The shop agrees to sign on the phone. Its name, signature, date and these exact words are stored, and both sides can print them at any time.$en$,
$ur$1۔ یہ کیا ہے
یہ زاہی بازار اور اوپر لکھی دکان کے درمیان معاہدہ ہے۔ زاہی بازار ایک بازار ہے: وہ دکان کا سامان دکھاتا ہے، آرڈر پہنچاتا ہے اور ڈیلیوری اور شکایت میں مدد کرتا ہے۔ سامان دکان بیچتی ہے، زاہی بازار نہیں۔

2۔ دستخط کون کرے
دستخط کرنے والا دکان کا مالک ہے یا اسے دکان کی طرف سے اجازت ہے، عمر کم از کم 18 سال ہے، اور اس نے اپنا اصل نام، پتہ، موبائل نمبر اور شناختی کارڈ دیا ہے۔

3۔ سچا سامان
دکان سامان ویسا ہی دکھائے جیسا ہے: اصل تصویر، درست قیمت، نیا یا استعمال شدہ، اور وہی وارنٹی جو واقعی دیتی ہے۔ استعمال شدہ، مرمت شدہ یا نان پی ٹی اے چیز کو صاف لکھا جائے۔ نقل کو اصل برانڈ کہہ کر نہ بیچا جائے۔

4۔ کیا نہیں بیچا جا سکتا
جو چیز پاکستان کے قانون میں منع ہے: اسلحہ، منشیات، شراب، چوری یا اسمگل شدہ مال، نقلی برانڈ، میعاد گزری خوراک یا دوا، اور ممنوعہ سامان کی پالیسی میں لکھی ہر چیز۔ دوا صرف قانونی لائسنس کے ساتھ۔

5۔ آرڈر
دکان ہر آرڈر کا جواب اپنی کیٹیگری کے وقت میں دے، سٹاک درست رکھے، سامان اچھی طرح پیک کرے اور وہی چیز اسی قیمت پر دے جو دکھائی گئی۔ نہ دے سکے تو فوراً بتائے۔

6۔ ڈیلیوری اور کوڈ
سامان گاہک کے کوڈ پر دیا جاتا ہے۔ جب تک سامان گاہک کے ہاتھ میں نہ ہو، دکان کوڈ نہ مانگے۔

7۔ واپسی
دکان واپسی اور رقم کی پالیسی پر چلے گی۔ سامان غلط، ٹوٹا یا تصویر سے مختلف ہو تو بدل کر دے گی یا رقم واپس کرے گی۔ دکان اور گاہک متفق نہ ہوں تو زاہی بازار دونوں کی بات سن کر فیصلہ کرے گا۔

8۔ کمیشن اور رقم
زاہی بازار ہر پہنچے ہوئے آرڈر پر کمیشن لیتا ہے۔ دستخط کے دن کی شرح اوپر لکھی ہے؛ تبدیلی لاگو ہونے سے پہلے بتائی جائے گی اور پرانے آرڈر پر اثر نہیں ہوگا۔ نقد دکان خود لے تو کمیشن اس کے ذمے ہے؛ زاہی بازار لے تو باقی رقم دکان کو دی جائے گی۔ ہر رقم دکان کے حساب میں دونوں کو نظر آتی ہے۔ دکان کے اپنے کوپن اور ڈیل کا خرچہ دکان کا ہے۔

9۔ ٹیکس
دکان اپنے ٹیکس کی خود ذمہ دار ہے اور اپنا درست این ٹی این (اور ہو تو ایس ٹی آر این) دے گی۔ جہاں قانون کہے، زاہی بازار کو ادائیگی سے ٹیکس کاٹنا اور دکان کا نام، پتہ، ٹیکس نمبر اور فروخت ٹیکس کے محکمے کو بتانا پڑ سکتا ہے۔

10۔ گاہک کی معلومات
گاہک کا نام، نمبر اور پتہ صرف اسی آرڈر کے لیے ہے۔ دکان اسے نہ بیچے گی، نہ کسی کو دے گی، نہ کسی اور اشتہار کے لیے استعمال کرے گی۔

11۔ دکان کے کاغذ اور تصویریں
زاہی بازار شناختی کاغذ خفیہ رکھتا ہے، دکان کی جانچ اور جھگڑے کی صورت کے لیے۔ دکان اجازت دیتی ہے کہ اس کا نام، لوگو اور تصویریں بازار اور اس کے اشتہار میں دکھائی جائیں۔ جو تصویریں دکان ڈالے، ان کے استعمال کا اسے حق ہو۔

12۔ روکنا اور ختم کرنا
جو دکان معاہدہ توڑے، گاہک کو دھوکہ دے یا کمیشن نہ دے، زاہی بازار اس کا سامان چھپا یا دکان روک سکتا ہے۔ وجہ بتائی جائے گی اور دکان ایپ میں اپیل کر سکتی ہے۔ دونوں میں سے کوئی بھی کسی وقت معاہدہ ختم کر سکتا ہے؛ چلتے آرڈر پورے ہوں گے اور ہر بقایا رقم ادا ہوگی۔

13۔ ذمہ داری
دکان اپنے سامان اور گاہک سے کہی بات کی ذمہ دار ہے۔ دکان کے سامان کی وجہ سے کوئی دعویٰ ہو تو دکان اسے نمٹائے گی۔

14۔ تبدیلی
نیا معاہدہ لاگو ہونے سے پہلے ایپ میں دکھایا جائے گا۔ دکان نئے معاہدے پر دستخط کے بعد کام جاری رکھے گی۔

15۔ قانون اور جھگڑا
دونوں پہلے بات چیت سے حل نکالیں گے۔ پاکستان کا قانون لاگو ہوگا۔ زاہی بازار کے دفتر کے علاقے کی عدالت مجاز ہے، سوائے اس کے کہ قانون کچھ اور کہے۔

16۔ دستخط
دکان فون پر دستخط کرنے پر راضی ہے۔ نام، دستخط، تاریخ اور یہی الفاظ محفوظ رہیں گے، اور دونوں جب چاہیں پرنٹ نکال سکتے ہیں۔$ur$),
('prohibited-products', $en$These things may not be sold on Zahi Bazaar

Weapons, ammunition, explosives and fireworks.
Drugs, alcohol and tobacco or vapes for people under 18.
Medicine without the licence the law asks for, and anything expired.
Stolen or smuggled goods, SIM cards in another person's name, copies of official papers.
Fake brands sold as original.
Indecent material and anything that insults a religion or a group of people.
Wild animals and what is made from them, when the law protects them.
Tools for spying, breaking into accounts or cheating.

What happens
Such an item is taken off. The shop can be paused or removed, and where the law asks for it the authorities are told.

Have you seen one?
Tell us under Help with a link or a photo.$en$,
$ur$یہ چیزیں زاہی بازار پر نہیں بیچی جا سکتیں

اسلحہ، گولیاں، دھماکہ خیز مواد اور پٹاخے۔
منشیات، شراب، اور 18 سال سے کم عمر کو تمباکو یا ویپ۔
قانونی لائسنس کے بغیر دوا، اور ہر میعاد گزری چیز۔
چوری یا اسمگل شدہ مال، کسی اور کے نام کی سم، سرکاری کاغذ کی نقل۔
اصل کہہ کر نقلی برانڈ۔
فحش مواد، اور جو کسی مذہب یا گروہ کی توہین کرے۔
وہ جنگلی جانور یا ان سے بنی چیزیں جنہیں قانون تحفظ دیتا ہے۔
جاسوسی، اکاؤنٹ توڑنے یا دھوکے کے آلات۔

پھر کیا ہوتا ہے
ایسی چیز ہٹا دی جاتی ہے۔ دکان روکی یا ختم کی جا سکتی ہے، اور جہاں قانون کہے وہاں اداروں کو بتایا جاتا ہے۔

آپ نے ایسی چیز دیکھی؟
مدد والے صفحے پر لنک یا تصویر کے ساتھ بتائیں۔$ur$),
('complaints', $en$How to complain

1. Talk to the shop first: open the order and call, or use the chat. Most things are solved there.
2. Not solved? Open Help and write to Zahi Bazaar with your order number and photos.
3. We hear both sides and look at the order, the photos and the chat. You get the decision in the app.

What helps
The order number, photos of the goods and the parcel, and what you would like: another item, or the money back.

Your rights
This does not take away any right the law gives you. A buyer in Punjab can also go to the District Consumer Council or the Consumer Court under the Punjab Consumer Protection Act 2005. The law sets short time limits, so do not wait long.$en$,
$ur$شکایت کیسے کریں

1۔ پہلے دکان سے بات کریں: آرڈر کھولیں اور کال یا چیٹ کریں۔ زیادہ تر بات وہیں حل ہو جاتی ہے۔
2۔ حل نہ ہو تو مدد والا صفحہ کھولیں اور آرڈر نمبر اور تصویروں کے ساتھ زاہی بازار کو لکھیں۔
3۔ ہم دونوں کی بات سنتے ہیں اور آرڈر، تصویریں اور چیٹ دیکھتے ہیں۔ فیصلہ ایپ میں ملتا ہے۔

کیا کام آتا ہے
آرڈر نمبر، سامان اور پارسل کی تصویر، اور آپ کیا چاہتے ہیں: دوسری چیز یا رقم واپس۔

آپ کے حقوق
اس سے آپ کا کوئی قانونی حق ختم نہیں ہوتا۔ پنجاب کا خریدار، پنجاب تحفظ صارف ایکٹ 2005 کے تحت ضلعی کونسل برائے تحفظ صارف یا صارف عدالت بھی جا سکتا ہے۔ قانون میں وقت کی حد کم ہے، اس لیے زیادہ انتظار نہ کریں۔$ur$),
('delivery', $en$Who delivers
The shop itself, a Zahi rider or a courier. The item's page shows which, the fee and the usual time.

The time
The times shown are what the shop expects. Rain, a closed road or a wrong address can make it longer. A closed shop delivers after it opens.

At the door
Look at the goods first. When they are right, tell the code from your order and pay the amount shown. Do not give the code before you have the goods.

Nobody at home
The rider calls you. When the goods cannot be handed over, they go back to the shop. Refusing parcels again and again can end cash orders for an account.$en$,
$ur$کون پہنچاتا ہے
دکان خود، زاہی رائیڈر یا کورئیر۔ چیز کے صفحے پر طریقہ، فیس اور عام وقت لکھا ہوتا ہے۔

وقت
لکھا ہوا وقت دکان کا اندازہ ہے۔ بارش، بند سڑک یا غلط پتے سے دیر ہو سکتی ہے۔ بند دکان کھلنے کے بعد پہنچاتی ہے۔

دروازے پر
پہلے سامان دیکھیں۔ درست ہو تو آرڈر کا کوڈ بتائیں اور لکھی ہوئی رقم دیں۔ سامان ملنے سے پہلے کوڈ نہ دیں۔

گھر پر کوئی نہ ہو
رائیڈر آپ کو کال کرتا ہے۔ سامان نہ دیا جا سکے تو دکان کو واپس جاتا ہے۔ بار بار پارسل نہ لینے پر اس اکاؤنٹ کے نقد آرڈر بند ہو سکتے ہیں۔$ur$),
('account-deletion', $en$How to delete your account
Open Account, then Delete account, or the page zahi.pk/delete-account. We look at the request and delete the account. Open orders are finished first.

What is deleted
Your name, number, email, addresses, saved items, chats and messages.

What stays
The record of past orders and payments, without your name and number, because the accounts and the law need it.$en$,
$ur$اکاؤنٹ کیسے حذف کریں
اکاؤنٹ کھولیں، پھر اکاؤنٹ حذف کریں، یا صفحہ zahi.pk/delete-account۔ ہم درخواست دیکھ کر اکاؤنٹ حذف کر دیتے ہیں۔ چلتے آرڈر پہلے پورے ہوتے ہیں۔

کیا مٹ جاتا ہے
آپ کا نام، نمبر، ای میل، پتے، پسند کی چیزیں، چیٹ اور پیغامات۔

کیا رہتا ہے
پرانے آرڈر اور ادائیگی کا ریکارڈ، آپ کے نام اور نمبر کے بغیر، کیونکہ حساب اور قانون کو اس کی ضرورت ہے۔$ur$),
('data-retention', $en$How long we keep things

Account details: as long as the account exists.
Orders, payments and accounts: they stay, because the accounts and the tax law need them. After an account is deleted they no longer carry the name and number.
Identity papers of shops: as long as the shop is open. When a newer paper is accepted, the older photo is deleted. When a shop is rejected or removed, its papers are deleted after a set time, 90 days unless changed.
Signed agreements: they stay, as proof for both sides.
Identity cards of riders: until the rider's account is deleted.
Backups: copies are made to protect the data. Deleted things disappear from them when the old copies are replaced.$en$,
$ur$ہم چیزیں کتنے وقت رکھتے ہیں

اکاؤنٹ کی معلومات: جب تک اکاؤنٹ ہے۔
آرڈر، ادائیگی اور حساب: رہتے ہیں، کیونکہ حساب اور ٹیکس کے قانون کو ان کی ضرورت ہے۔ اکاؤنٹ حذف ہونے کے بعد ان پر نام اور نمبر نہیں رہتا۔
دکانوں کے شناختی کاغذ: جب تک دکان کھلی ہے۔ نیا کاغذ منظور ہو تو پرانی تصویر مٹ جاتی ہے۔ دکان مسترد یا ختم ہو تو کاغذ مقررہ وقت کے بعد مٹتے ہیں، عام طور پر 90 دن۔
دستخط شدہ معاہدے: رہتے ہیں، دونوں کے لیے ثبوت۔
رائیڈر کے شناختی کارڈ: جب تک رائیڈر کا اکاؤنٹ حذف نہ ہو۔
بیک اپ: ڈیٹا بچانے کے لیے نقلیں بنتی ہیں۔ مٹی ہوئی چیزیں ان میں سے تب جاتی ہیں جب پرانی نقل کی جگہ نئی آتی ہے۔$ur$)
) AS t(slug, en, ur) WHERE l.slug = t.slug AND l.version = 1 AND length(l.body_en) < 200;
