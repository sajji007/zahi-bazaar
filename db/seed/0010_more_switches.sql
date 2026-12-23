-- More switches: every module the owner may want to stop, and which news he gets himself.
INSERT INTO feature_flags (key, enabled, description, name_en, name_ur, category, allowed_scopes, sort_order) VALUES
 ('shop_look',          true, 'Shop banner, pictures, colour and notice', 'Shop banner and pictures', 'دکان کا بینر اور تصویریں', 'sellers', '{}', 300),
 ('customer_block',     true, 'A shop can stop taking orders from a customer', 'Shop can block a customer', 'گاہک کو روکنا', 'sellers', '{}', 310),
 ('seller_team',        true, 'A shop can add its own staff', 'Shop staff', 'دکان کا عملہ', 'sellers', '{}', 320),
 ('product_import',     true, 'Adding many products from a file', 'Products from a file', 'فائل سے سامان', 'sellers', '{}', 330),
 ('seller_reports',     true, 'Sales report for shops', 'Shop sales report', 'دکان کی رپورٹ', 'sellers', '{}', 340),
 ('returns',            true, 'Customers can ask to return an item', 'Returns', 'واپسی', 'customer', '{}', 155),
 ('push_notifications', true, 'Notifications on phones and computers', 'Phone notifications', 'فون پر اطلاعات', 'system', '{}', 225),
 ('show_shortcuts',     true, 'The round shortcut buttons on the home page', 'Home page shortcuts', 'فوری راستے', 'display', '{platform}', 1140),
 ('show_feed',          true, '"Just for you" at the end of the home page', 'Just for you', 'آپ کے لیے', 'display', '{platform}', 1150),
 ('alert_orders',         true, 'Every new order in any shop', 'New orders', 'نئے آرڈر', 'alerts', '{}', 400),
 ('alert_new_sellers',    true, 'Somebody asks to open a shop', 'New shops', 'نئی دکانیں', 'alerts', '{}', 410),
 ('alert_seller_changes', true, 'A shop is approved, stopped or removed', 'Changes to shops', 'دکانوں میں تبدیلی', 'alerts', '{}', 420),
 ('alert_deletes',        true, 'Something was deleted, or somebody asks to delete an account', 'Deletions', 'کچھ ہٹایا گیا', 'alerts', '{}', 430),
 ('alert_products',       true, 'A product waits for your check', 'Products to check', 'چیک کے لیے سامان', 'alerts', '{}', 440),
 ('alert_returns',        true, 'A customer asks to return something', 'Returns', 'واپسی کی درخواست', 'alerts', '{}', 450),
 ('alert_support',        true, 'Help requests, complaints and appeals', 'Help and complaints', 'مدد اور شکایت', 'alerts', '{}', 460),
 ('alert_money',          true, 'A shop says it paid its commission', 'Payments', 'ادائیگی', 'alerts', '{}', 470),
 ('alert_customers',      true, 'A new customer account', 'New customers', 'نئے گاہک', 'alerts', '{}', 480)
ON CONFLICT (key) DO NOTHING;

INSERT INTO setting_definitions (key, section, label_en, label_ur, help_en, value_type, constraints, default_value, allowed_scopes, is_public, requires_reauth, requires_app_build, sort_order) VALUES
 ('marketplace.max_items_per_order','marketplace','Most pieces in one order','ایک آرڈر میں زیادہ سے زیادہ','More pieces than this cannot be ordered at once.','integer','{"min":1,"max":5000}','500','{}',false,false,false,45),
 ('payment.cod_stop_after_refused','payment','Stop cash orders after refusals','انکار کے بعد کیش آرڈر بند','A customer who refused this many parcels, and never took one since, cannot order with cash. 0 = never stop.','integer','{"min":0,"max":20}','0','{}',false,false,false,25),
 ('seller.max_shop_photos','seller','Pictures per shop','دکان کی تصویریں','How many pictures a shop can show on its page.','integer','{"min":0,"max":12}','6','{}',true,false,false,80),
 ('seller.max_first_items','seller','Items a shop can put first','سب سے اوپر والا سامان','How many items a shop can keep at the top of its page.','integer','{"min":0,"max":24}','8','{}',false,false,false,85),
 ('website.official_home_items','website','Official Store items on the home page','ہوم پیج پر آفیشل اسٹور کا سامان','How many of your own items show in the Official Store part of the home page. 0 = only the store itself.','integer','{"min":0,"max":20}','8','{}',false,false,false,30)
ON CONFLICT (key) DO NOTHING;
