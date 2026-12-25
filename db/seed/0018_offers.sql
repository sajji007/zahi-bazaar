-- Switches of the list A to T. Those that cost the owner money start OFF and cannot be switched on before their amounts are written.
INSERT INTO feature_flags (key, enabled, description, name_en, name_ur, category, allowed_scopes, depends_on, sort_order) VALUES
 ('follow_shops', true, 'Customers follow a shop and hear of its news', 'Follow a shop', 'دکان کو فالو کرنا', 'customer', '{}', '{}', 210),
 ('similar_items', true, 'More like this on the item page', 'Similar items', 'اس جیسی اور چیزیں', 'customer', '{}', '{}', 211),
 ('price_alerts', true, 'A message when a wished item gets cheaper', 'Price drop messages', 'قیمت کم ہونے کی خبر', 'customer', '{}', '{wishlist}', 212),
 ('bulk_requests', true, 'Customers ask a shop for a price for many pieces', 'Price for many pieces', 'زیادہ سامان کا ریٹ', 'customer', '{}', '{}', 213),
 ('money_back_promise', true, 'The money-back promise on items that can be returned', 'Money-back promise', 'پیسے واپس کا وعدہ', 'customer', '{}', '{returns}', 214),
 ('verified_badge', true, 'The badge of shops the owner has checked himself', 'Checked shop badge', 'اصلی دکان کا نشان', 'sellers', '{}', '{}', 215),
 ('collect_coupons', true, 'Coupons are collected with a tap and used by themselves', 'Collect coupons', 'کوپن جمع کرنا', 'marketing', '{}', '{coupons}', 216),
 ('bundle_deals', true, 'Any 3 for one price', 'Any 3 deals', 'کوئی بھی 3 لیں', 'marketing', '{}', '{}', 217),
 ('upcoming_sales', true, 'Flash sales are shown before they start', 'Coming sales', 'آنے والی سیل', 'marketing', '{}', '{flash_sales}', 218),
 ('free_delivery_bar', true, 'How much is missing for free delivery', 'Free delivery bar', 'فری ڈیلیوری کی پٹی', 'marketing', '{}', '{}', 219),
 ('late_credit', false, 'A coupon when an order comes late', 'Something back when late', 'دیر پر معاوضہ', 'marketing', '{}', '{coupons}', 222),
 ('price_protection', false, 'The difference back when the price falls after buying', 'Price fell: difference back', 'قیمت گرنے پر فرق واپس', 'marketing', '{}', '{coupons}', 223),
 ('one_trip', false, 'One rider collects from all shops of an order', 'One trip for several shops', 'کئی دکانیں ایک ڈیلیوری', 'delivery', '{}', '{zahi_rider_network}', 224),
 ('warranty_info', true, 'Warranty on items where it belongs', 'Warranty', 'وارنٹی', 'customer', '{}', '{}', 225),
 ('pta_badge', true, 'PTA approved on mobiles', 'PTA approved', 'پی ٹی اے', 'customer', '{}', '{}', 226),
 ('used_items', true, 'Used things apart from new ones', 'Used things apart', 'استعمال شدہ الگ', 'customer', '{}', '{}', 227),
 ('brand_price_filter', true, 'Search by brand and by price', 'By brand and price', 'برانڈ اور قیمت سے', 'customer', '{}', '{}', 228),
 ('spec_table', true, 'Specification table', 'Specifications', 'تفصیلات کا ٹیبل', 'customer', '{}', '{}', 229)
ON CONFLICT (key) DO NOTHING;
UPDATE feature_flags SET depends_on = '{coupons}' WHERE key = 'referral_system';

-- null = the owner has not decided yet
INSERT INTO setting_definitions (key, section, label_en, label_ur, help_en, value_type, constraints, default_value, allowed_scopes, is_public, requires_reauth, requires_app_build, sort_order) VALUES
 ('loyalty.coin_value','marketing','What one coin is worth','ایک کوائن کی قیمت','The discount one coin gives.','money','{"min":1,"max":10000}','null','{}',true,false,false,300),
 ('loyalty.coins_per_100','marketing','Coins for every Rs. 100 delivered','ہر 100 روپے پر کوائن','Given when the order has arrived.','integer','{"min":1,"max":100}','null','{}',true,false,false,301),
 ('loyalty.max_percent','marketing','Largest part of an order paid with coins','آرڈر کا زیادہ سے زیادہ حصہ','In percent of the items.','percent_bps','{"min":100,"max":5000}','null','{}',true,false,false,302),
 ('referral.reward_inviter','marketing','Reward for the one who brings a friend','دوست لانے والے کا انعام','A coupon, after the friend''s first order has arrived.','money','{"min":100,"max":500000}','null','{}',true,false,false,303),
 ('referral.reward_friend','marketing','Reward for the friend','دوست کا انعام','A coupon after the first order has arrived. 0 = nothing.','money','{"min":0,"max":500000}','null','{}',true,false,false,304),
 ('referral.max_per_month','marketing','Most rewarded friends in a month','ایک مہینے میں زیادہ سے زیادہ دوست','For one customer.','integer','{"min":1,"max":1000}','10','{}',false,false,false,305),
 ('late.amount','marketing','Coupon when an order is late','دیر پر کوپن','The amount of the coupon.','money','{"min":100,"max":500000}','null','{}',true,false,false,306),
 ('late.grace_minutes','marketing','How late (minutes) before it counts','کتنی دیر پر','Minutes after the promised time.','integer','{"min":0,"max":10080}','null','{}',false,false,false,307),
 ('late.paid_by','marketing','Who pays for a late order','دیر کا خرچہ کون دے','zahi or shop. A coupon paid by the shop works only in that shop.','enum','{"options":["zahi","shop"]}','null','{}',false,false,false,308),
 ('price_protect.days','marketing','Days after delivery the price is watched','کتنے دن قیمت دیکھیں','If the price falls in these days, the difference comes back as a coupon.','integer','{"min":1,"max":30}','null','{}',true,false,false,309),
 ('price_protect.max_amount','marketing','Largest difference given back','زیادہ سے زیادہ فرق','For one item of an order.','money','{"min":100,"max":10000000}','null','{}',false,false,false,310),
 ('price_protect.paid_by','marketing','Who pays the difference','فرق کون دے','zahi or shop. A coupon paid by the shop works only in that shop.','enum','{"options":["zahi","shop"]}','null','{}',false,false,false,311),
 ('delivery.one_trip_extra_shop','delivery','Delivery fee for every further shop','ہر اگلی دکان کی فیس','When one rider collects from several shops: the first shop at the usual fee, every further one at this fee. 0 = free.','money','{"min":0,"max":100000}','null','{}',true,false,false,312),
 ('rewards.coupon_days','marketing','How long a reward coupon is valid (days)','انعامی کوپن کتنے دن چلے','For the coupons above.','integer','{"min":1,"max":365}','30','{}',false,false,false,313)
ON CONFLICT (key) DO NOTHING;

-- Which facts belong to which category. Subcategories follow their parent. The owner can change it in Categories.
UPDATE categories SET attribute_schema = v.s::jsonb FROM (VALUES
 ('mobiles', '{"warranty":true,"pta":true,"condition":true,"brand":true,"prices":[10000,20000,30000,50000,100000],"specs":[["ram","RAM","ریم"],["storage","Storage","سٹوریج"],["battery","Battery","بیٹری"],["screen","Screen","سکرین"],["camera","Camera","کیمرا"],["colour","Colour","رنگ"]]}'),
 ('electronics', '{"warranty":true,"condition":true,"brand":true,"prices":[2000,5000,10000,25000,50000],"specs":[["model","Model","ماڈل"],["power","Power","پاور"],["size","Size","سائز"],["colour","Colour","رنگ"]]}'),
 ('home-kitchen', '{"warranty":true,"brand":true,"specs":[["material","Material","میٹیریل"],["size","Size","سائز"],["colour","Colour","رنگ"]]}'),
 ('fashion', '{"brand":true,"specs":[["fabric","Fabric","کپڑا"],["colour","Colour","رنگ"],["fit","For","کس کے لیے"]]}'),
 ('baby-kids', '{"brand":true,"specs":[["age","Age","عمر"],["material","Material","میٹیریل"]]}'),
 ('health-beauty', '{"brand":true}'),
 ('books-stationery', '{"condition":true,"specs":[["author","Author","مصنف"],["class","Class","کلاس"]]}')
) AS v(slug, s) WHERE categories.slug = v.slug AND categories.attribute_schema::text IN ('[]','{}');
