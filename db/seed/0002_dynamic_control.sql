-- Seed for the universal dynamic control system. Idempotent.

-- ---------------------------------------------------------------- granular permissions
INSERT INTO permissions (code, description) VALUES
 ('settings.view','View the Settings Center'),
 ('settings.manage','Change settings in the Settings Center'),
 ('features.manage','Enable or disable features in the Feature Manager'),
 ('website.manage','Edit header, footer, menus, homepage builder and announcement bar'),
 ('pages.manage','Create and publish custom informational pages'),
 ('official_store.manage','Manage Official Store branding and status'),
 ('banners.manage','Manage banners and promotional sections'),
 ('fees.manage','Manage seller fees, featured and advertising charges'),
 ('roles.manage','Create custom roles and assign permissions'),
 ('trash.view','View the Trash Bin'),
 ('trash.restore','Restore deleted items'),
 ('trash.purge','Permanently delete eligible items after validation'),
 ('data.export','Export data to CSV'),
 ('data.import','Import data from CSV'),
 ('config.rollback','Roll back configuration to an earlier version')
ON CONFLICT (code) DO NOTHING;
INSERT INTO role_permissions (role_code, permission_code) SELECT 'super_admin', code FROM permissions ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_code, permission_code) VALUES
 ('admin_staff','settings.view'),('admin_staff','banners.manage'),('admin_staff','pages.manage'),('admin_staff','trash.view'),
 ('admin_staff','data.export'),('city_manager','banners.manage'),('city_manager','city.manage'),('city_manager','data.export'),('finance','data.export'),
 ('finance','settings.view')
ON CONFLICT DO NOTHING;
UPDATE roles SET is_system = true WHERE code IN ('super_admin','admin_staff','finance','city_manager','support_agent','seller_owner',
  'seller_manager','seller_catalog','seller_delivery','rider','customer');

-- ---------------------------------------------------------------- feature manager
DELETE FROM feature_flags WHERE key = 'reviews';   -- replaced by product_reviews + seller_reviews
INSERT INTO feature_flags (key, enabled, description) VALUES
 ('official_store',  true,  'Platform-owned Zahi Bazaar Official store'),
 ('wishlist',        true,  'Customer wishlist'),
 ('product_reviews', true,  'Customers can review products they bought'),
 ('seller_reviews',  true,  'Customers can rate the seller after delivery'),
 ('featured_stores', true,  'Featured stores on the homepage'),
 ('customer_support',true,  'Support tickets for customers and sellers'),
 ('maintenance_mode',false, 'Storefront shows a maintenance notice; ordering is paused. Admin portals keep working.')
ON CONFLICT (key) DO NOTHING;

UPDATE feature_flags f SET name_en = v.name_en, name_ur = v.name_ur, category = v.category, depends_on = v.deps::text[],
       allowed_scopes = v.scopes::text[], sort_order = v.ord
FROM (VALUES
 ('official_store','Official Store','آفیشل اسٹور','marketplace','{}','{city,platform}',10),
 ('local_marketplace','Local Shopping','مقامی خریداری','marketplace','{}','{city,platform}',20),
 ('nationwide_marketplace','Nationwide Shopping','پورا پاکستان','marketplace','{}','{city,platform}',30),
 ('seller_self_delivery','Seller Self Delivery','دکاندار کی اپنی ڈیلیوری','delivery','{local_marketplace}','{city,seller}',40),
 ('zahi_rider_network','Platform Rider Delivery','زاہی رائیڈر ڈیلیوری','delivery','{local_marketplace}','{city}',50),
 ('courier_delivery','Courier Delivery','کورئیر ڈیلیوری','delivery','{nationwide_marketplace}','{city,seller,category}',60),
 ('store_pickup','Store Pickup','دکان سے وصولی','delivery','{}','{city,seller}',70),
 ('cod','Cash on Delivery','کیش آن ڈیلیوری','payments','{}','{city,seller,category}',80),
 ('online_payments','Online Payments','آن لائن ادائیگی','payments','{}','{city,platform}',90),
 ('bank_transfer','Bank Transfer','بینک ٹرانسفر','payments','{}','{city}',95),
 ('coupons','Coupons','کوپن','marketing','{}','{city,seller}',100),
 ('flash_sales','Flash Sales','فلیش سیل','marketing','{}','{city,seller,category}',110),
 ('referral_system','Referral Program','ریفرل پروگرام','marketing','{}','{city}',120),
 ('loyalty_program','Loyalty Program','لائلٹی پروگرام','marketing','{}','{city}',130),
 ('wishlist','Wishlist','پسندیدہ فہرست','customer','{}','{platform}',140),
 ('product_reviews','Product Reviews','پروڈکٹ ریویوز','customer','{}','{category,seller}',150),
 ('seller_reviews','Seller Reviews','دکاندار ریٹنگ','customer','{}','{seller}',160),
 ('sponsored_products','Sponsored Products','اسپانسرڈ پروڈکٹس','marketing','{}','{city}',170),
 ('featured_stores','Featured Stores','نمایاں دکانیں','marketing','{}','{city}',180),
 ('customer_support','Customer Support','کسٹمر سپورٹ','customer','{}','{platform}',190),
 ('seller_registration','Seller Registration','دکاندار رجسٹریشن','accounts','{}','{city,platform}',200),
 ('customer_registration','Customer Registration','کسٹمر رجسٹریشن','accounts','{}','{city,platform}',210),
 ('guest_checkout','Guest Checkout','بغیر اکاؤنٹ آرڈر','accounts','{cod}','{city}',220),
 ('maintenance_mode','Maintenance Mode','مینٹیننس موڈ','system','{}','{platform}',230),
 ('product_videos','Product Videos','پروڈکٹ ویڈیوز','marketplace','{}','{category}',240),
 ('chat','Customer-Seller Chat','چیٹ','customer','{}','{city}',250),
 ('franchise_features','Franchise Features','فرنچائز','system','{}','{city}',260),
 ('future_integrations','Zahi Integrations','زاہی انٹیگریشنز','system','{}','{seller}',270),
 ('live_gps_tracking','Live GPS Tracking','لائیو جی پی ایس','delivery','{zahi_rider_network}','{city}',280)
) AS v(key, name_en, name_ur, category, deps, scopes, ord)
WHERE f.key = v.key;

-- ---------------------------------------------------------------- settings registry (Settings Center)
INSERT INTO setting_definitions (key, section, label_en, label_ur, help_en, value_type, constraints, default_value, allowed_scopes, is_public, requires_reauth, requires_app_build, sort_order) VALUES
 -- general
 ('general.timezone','general','Time zone','ٹائم زون','Time zone used for reports, schedules and order times.','enum','{"options":["Asia/Karachi"]}','"Asia/Karachi"','{}',true,false,false,10),
 ('general.default_locale','general','Default language','ڈیفالٹ زبان','Language shown to new visitors. Customers can switch any time.','enum','{"options":["ur","en"]}','"ur"','{}',true,false,false,20),
 ('general.currency','general','Currency','کرنسی','All prices are in Pakistani Rupees; stored internally in paisa.','enum','{"options":["PKR"]}','"PKR"','{}',true,false,false,30),
 ('general.support_phone','general','Support phone','سپورٹ فون','Shown on the website, app and invoices.','phone','{}','null','{city}',true,false,false,40),
 ('general.support_email','general','Support email','سپورٹ ای میل','Shown on the website, app and invoices.','email','{}','null','{}',true,false,false,50),
 ('support_whatsapp','general','Support WhatsApp link','واٹس ایپ سپورٹ','WhatsApp link customers can tap for help.','url','{}','null','{city}',true,false,false,60),
 -- website / mobile app
 ('website.products_per_page','website','Products per page','فی صفحہ پروڈکٹس','How many products a search or category page shows at once.','integer','{"min":8,"max":60}','24','{}',true,false,false,10),
 ('website.config_cache_seconds','website','Config refresh interval (seconds)','ریفریش وقفہ','How quickly website and app pick up published changes.','integer','{"min":15,"max":3600}','60','{}',true,false,false,20),
 ('mobile.min_supported_version','mobile_app','Minimum Android app version','کم از کم ایپ ورژن','Older app versions are asked to update.','text','{"maxLength":20}','"1.0.0"','{}',true,false,false,10),
 ('mobile.force_update_message_en','mobile_app','Update message (English)','اپڈیٹ پیغام','Shown when an update is required.','text','{"maxLength":200}','"A new version of Zahi Bazaar is available. Please update."','{}',true,false,false,20),
 ('mobile.app_display_name','mobile_app','Android app name under the icon','ایپ کا نام','Changing the name under the launcher icon needs a new Android build and Play Store update.','text','{"maxLength":30}','"Zahi Bazaar"','{}',true,false,true,30),
 -- marketplace
 ('marketplace.min_order_value','marketplace','Minimum order value','کم از کم آرڈر','Smallest basket a customer can check out. Sellers can set higher minimums.','money','{"min":0}','0','{city,seller}',true,false,false,10),
 ('reservation_minutes','marketplace','Stock hold for unconfirmed orders (minutes)','اسٹاک ہولڈ','How long stock stays reserved while a seller has not confirmed the order.','duration_minutes','{"min":30,"max":10080}','2880','{city}',false,false,false,20),
 ('pickup_expiry_hours','marketplace','Pickup waiting time (hours)','پک اپ مدت','How long a ready-for-pickup order waits before it expires.','duration_hours','{"min":6,"max":336}','72','{city,seller}',true,false,false,30),
 ('marketplace.customer_cancel_until','marketplace','Customer can cancel until','کسٹمر کینسل','Last order stage at which a customer can cancel from the app.','enum','{"options":["pending","confirmed"]}','"confirmed"','{}',true,false,false,40),
 -- seller
 ('seller.default_credit_limit','seller','Default commission credit limit','کریڈٹ حد','Unpaid commission allowed before new orders pause. Existing orders are never affected.','money','{"min":0}','2000000','{city}',false,true,false,10),
 ('seller.default_commission_due_days','seller','Commission due days','واجب الادا دن','Days a seller has to pay commission collected on cash orders.','duration_days','{"min":1,"max":60}','7','{city}',false,true,false,20),
 ('seller.commission_free_trial_days','seller','Commission-free trial (days)','مفت مدت','New sellers pay no commission for this many days after approval.','duration_days','{"min":0,"max":365}','0','{city}',false,true,false,30),
 ('seller.settlement_frequency','seller','Settlement frequency','ادائیگی کا دورانیہ','How often seller payouts are prepared.','enum','{"options":["daily","weekly","manual"]}','"weekly"','{city,seller}',false,true,false,40),
 -- product
 ('product.require_moderation','product','Review new products before they go live','پروڈکٹ جائزہ','When on, new and edited listings wait for approval.','boolean','{}','true','{category,seller}',false,false,false,10),
 ('product.max_images','product','Images per product','تصاویر کی حد','Maximum images a seller can upload for one product.','integer','{"min":1,"max":20}','8','{category}',true,false,false,20),
 ('product.low_stock_default','product','Default low-stock alert','کم اسٹاک الرٹ','Sellers are alerted when available stock falls to this number.','integer','{"min":0,"max":1000}','5','{}',false,false,false,30),
 -- category
 ('category.default_return_days','category','Default return window (days)','واپسی کی مدت','Used for new categories. Each category can have its own window.','duration_days','{"min":0,"max":60}','7','{}',true,false,false,10),
 -- delivery
 ('rider_delivery_charge','delivery','Zahi rider delivery charge','رائیڈر چارج','Charged to the customer when a Zahi rider delivers.','money','{"min":0}','15000','{city}',true,false,false,10),
 ('rider_delivery_minutes','delivery','Zahi rider delivery time (minutes)','رائیڈر وقت','Estimated time shown at checkout.','duration_minutes','{"min":10,"max":1440}','90','{city}',true,false,false,20),
 ('delivery.default_seller_charge','delivery','Default seller delivery charge','ڈیلیوری چارج','Used when a new seller has not set their own charge.','money','{"min":0}','10000','{city}',true,false,false,30),
 ('delivery.free_delivery_above','delivery','Platform free-delivery threshold','مفت ڈیلیوری حد','Basket value above which platform-funded free delivery applies. Empty = off.','money','{"min":0}','null','{city,seller}',true,false,false,40),
 -- courier
 ('courier.default_weight_grams','courier','Default parcel weight (grams)','پارسل وزن','Used for courier rates when a product has no weight.','integer','{"min":50,"max":50000}','500','{}',false,false,false,10),
 ('courier.cod_remittance_days','courier','Expected courier COD remittance (days)','کورئیر ادائیگی','Bookings not reconciled after this many days are highlighted.','duration_days','{"min":1,"max":60}','7','{}',false,false,false,20),
 -- payment
 ('payment.cod_max_order_value','payment','Maximum COD order value','زیادہ سے زیادہ COD','Orders above this need another payment method. Empty = no limit.','money','{"min":0}','null','{city,seller,category}',true,false,false,10),
 ('payment.bank_transfer_instructions_en','payment','Bank transfer instructions','بینک ہدایات','Shown to customers who choose bank transfer. Do not paste passwords here.','text','{"maxLength":1000}','""','{}',true,false,false,20),
 -- commission (commission percentages themselves live in Commission Rules with full history)
 ('commission.include_shipping_default','commission','Charge commission on delivery fee','ڈیلیوری پر کمیشن','Default for new commission rules.','boolean','{}','false','{}',false,true,false,10),
 -- tax
 ('tax_bps','tax','Sales tax at checkout','سیلز ٹیکس','Applied to item value at checkout. Confirm the rate with your tax adviser.','percent_bps','{"min":0,"max":5000}','0','{city,category}',true,true,false,10),
 ('tax.prices_include_tax','tax','Prices already include tax','قیمت میں ٹیکس شامل','When on, tax is shown as included rather than added.','boolean','{}','true','{}',true,true,false,20),
 -- financial
 ('financial.payout_min_amount','financial','Minimum payout amount','کم از کم ادائیگی','Seller payouts below this roll over to the next settlement.','money','{"min":0}','50000','{}',false,true,false,10),
 ('financial.refund_window_days','financial','Refund processing target (days)','ریفنڈ مدت','Target time to pay approved refunds.','duration_days','{"min":1,"max":60}','7','{}',false,false,false,20),
 -- marketing
 ('marketing.max_discount_bps','marketing','Maximum coupon discount','زیادہ سے زیادہ رعایت','Highest percentage any coupon may give.','percent_bps','{"min":0,"max":9000}','5000','{city}',false,false,false,10),
 ('marketing.welcome_coupon_code','marketing','Welcome coupon code','خوش آمدید کوپن','Coupon offered to new customers. Leave empty for none.','text','{"maxLength":30}','null','{city}',true,false,false,20),
 -- notification
 ('notification.order_sms','notification','Send order SMS','آرڈر ایس ایم ایس','Needs an SMS provider and its cost approval before turning on.','boolean','{}','false','{}',false,true,false,10),
 ('notification.quiet_hours','notification','Marketing quiet hours','خاموش اوقات','No marketing notifications in this window.','json','{}','{"start":"22:00","end":"08:00"}','{}',false,false,false,20),
 -- customer
 ('customer.max_addresses','customer','Saved addresses per customer','پتوں کی حد','How many delivery addresses a customer can save.','integer','{"min":1,"max":50}','10','{}',true,false,false,10),
 ('max_orders_per_hour_per_user','customer','Orders per hour before review','فی گھنٹہ آرڈر','More orders than this from one customer are flagged for human review (not blocked).','integer','{"min":1,"max":1000}','10','{city}',false,false,false,20),
 ('max_failed_cod_before_flag','customer','Failed COD deliveries before review','ناکام COD','After this many refused COD deliveries a phone number is flagged for review.','integer','{"min":1,"max":50}','3','{city}',false,false,false,30),
 -- security
 ('security.session_days','security','Stay signed in (days)','سائن ان مدت','How long a login lasts without activity.','duration_days','{"min":1,"max":90}','30','{}',false,true,false,10),
 ('security.reauth_minutes','security','Re-confirm password after (minutes)','دوبارہ تصدیق','Sensitive admin actions ask for the password again after this time.','duration_minutes','{"min":1,"max":60}','10','{}',false,true,false,20),
 ('security.max_failed_logins','security','Failed logins before lock','غلط لاگ ان حد','Account is locked for 15 minutes after this many wrong passwords.','integer','{"min":3,"max":20}','5','{}',false,true,false,30),
 -- backup
 ('backup.daily_retention_days','backup','Keep daily backups (days)','بیک اپ مدت','Daily database backups older than this are removed.','duration_days','{"min":7,"max":365}','30','{}',false,true,false,10),
 ('backup.trash_retention_days','backup','Keep deleted items in Trash (days)','ٹریش مدت','Eligible items in the Trash Bin can be purged after this many days.','duration_days','{"min":7,"max":365}','30','{}',false,true,false,20),
 -- integration (no secrets here: provider keys live only in server secrets)
 ('integration.sms_provider','integration','SMS provider','ایس ایم ایس فراہم کنندہ','Which SMS service sends OTPs. API keys are kept in server secrets, never in this screen.','enum','{"options":["none","configured_provider"]}','"none"','{}',false,true,false,10),
 ('integration.courier_api_mode','integration','Courier integration mode','کورئیر انٹیگریشن','Manual until a courier API account is approved and connected.','enum','{"options":["manual","api"]}','"manual"','{}',false,true,false,20)
ON CONFLICT (key) DO NOTHING;

INSERT INTO platform_settings (key, value, description) VALUES ('config_revision', '1', 'Bumped on every published configuration change')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------- official store (permanent internal IDs)
INSERT INTO users (id, email, full_name, status)
VALUES ('a0000000-0000-4000-8000-000000000000', 'system@bazaar.zahi.pk', 'Zahi Bazaar System (no login)', 'suspended')
ON CONFLICT (id) DO NOTHING;
INSERT INTO sellers (id, owner_user_id, business_name, owner_name, contact_phone, city_id, shop_address, status,
                     management_model, is_platform_owned, approved_at, preferred_delivery_methods)
SELECT 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000000', 'Zahi Tech (platform-owned store)',
       'Zahi Tech', '+920000000000', c.id, 'To be set by Super Admin', 'approved', 'zahi_managed', true, now(),
       ARRAY['seller_delivery','pickup']::text[]
  FROM cities c WHERE c.slug = 'khairpur-tamewali'
ON CONFLICT (id) DO NOTHING;
INSERT INTO stores (id, seller_id, slug, name, name_ur, description, is_verified, is_official, show_badge, logo_key)
VALUES ('a0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'official',
        'Zahi Bazaar Official', 'زاہی بازار آفیشل', 'The official store of Zahi Bazaar, a product of Zahi Tech.',
        true, true, true, '/brand/zahi-bazaar-logo-square-1024.png')
ON CONFLICT (id) DO NOTHING;
INSERT INTO seller_delivery_settings (seller_id) VALUES ('a0000000-0000-4000-8000-000000000001') ON CONFLICT DO NOTHING;
INSERT INTO commission_rules (scope, seller_id, calc_type, rate_bps, note)
SELECT 'seller', 'a0000000-0000-4000-8000-000000000001', 'percentage', 0, 'Official store: platform-owned, no commission'
 WHERE NOT EXISTS (SELECT 1 FROM commission_rules WHERE seller_id = 'a0000000-0000-4000-8000-000000000001');
INSERT INTO platform_settings (key, value, description)
VALUES ('official_store_id', '"a0000000-0000-4000-8000-000000000002"', 'Permanent internal ID of the platform-owned official store')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------- configuration documents (protected defaults + first publish)
WITH docs(doc_key, data) AS (VALUES
 ('store:a0000000-0000-4000-8000-000000000002', jsonb_build_object(
    'name','Zahi Bazaar Official','nameUr','زاہی بازار آفیشل','logoKey','/brand/zahi-bazaar-logo-square-1024.png','bannerKey',null,
    'description','The official store of Zahi Bazaar, a product of Zahi Tech.','descriptionUr','زاہی بازار کا آفیشل اسٹور، زاہی ٹیک کی پیشکش۔',
    'colors', jsonb_build_object('primary','#1649A5','secondary','#10254C','accent','#E87918','background','#FFFFFF'),
    'badge', jsonb_build_object('visible',true,'labelEn','Official','labelUr','آفیشل'),
    'homepage', jsonb_build_object('visible',true,'position',15),'isActive',true)),
 ('website.header', jsonb_build_object('showLogo',true,'showSearch',true,'showCitySelector',true,'showCart',true,'sticky',true,
    'links', jsonb_build_array())),
 ('website.footer', jsonb_build_object('columns', jsonb_build_array(
      jsonb_build_object('titleEn','Zahi Bazaar','titleUr','زاہی بازار','links', jsonb_build_array(
         jsonb_build_object('labelEn','About','labelUr','ہمارے بارے میں','href','/pages/about'),
         jsonb_build_object('labelEn','Sell on Zahi Bazaar','labelUr','زاہی بازار پر بیچیں','href','/seller'))),
      jsonb_build_object('titleEn','Help','titleUr','مدد','links', jsonb_build_array(
         jsonb_build_object('labelEn','Returns','labelUr','واپسی','href','/legal/returns'),
         jsonb_build_object('labelEn','Delivery','labelUr','ڈیلیوری','href','/legal/delivery'),
         jsonb_build_object('labelEn','Privacy','labelUr','پرائیویسی','href','/legal/privacy'),
         jsonb_build_object('labelEn','Terms','labelUr','شرائط','href','/legal/terms')))),
    'showSocial',true,'copyrightEn','© Zahi Tech. All rights reserved.','ownershipLine','A Product of Zahi Tech')),
 ('website.menus', jsonb_build_object('main', jsonb_build_array(
      jsonb_build_object('id','m-home','labelEn','Home','labelUr','ہوم','href','/','visible',true),
      jsonb_build_object('id','m-local','labelEn','Local','labelUr','مقامی','href','/search?mode=local','visible',true),
      jsonb_build_object('id','m-pk','labelEn','Shop Pakistan','labelUr','پورا پاکستان','href','/search?mode=nationwide','visible',true),
      jsonb_build_object('id','m-official','labelEn','Official Store','labelUr','آفیشل اسٹور','href','/store/official','visible',true)))),
 ('website.announcement', jsonb_build_object('visible',false,'textEn','','textUr','','href',null,'background','#E87918','textColor','#FFFFFF')),
 ('homepage', jsonb_build_object('sections', jsonb_build_array(
      jsonb_build_object('id','s-banners','template','banners','visible',true,'layout','carousel','showOn','all'),
      jsonb_build_object('id','s-official','template','official_store','visible',true,'layout','strip','showOn','all','storeId','a0000000-0000-4000-8000-000000000002'),
      jsonb_build_object('id','s-categories','template','categories','titleEn','Categories','titleUr','کیٹیگریز','visible',true,'layout','grid','showOn','all'),
      jsonb_build_object('id','s-flash','template','flash_sale','titleEn','Flash Sale','titleUr','فلیش سیل','visible',true,'layout','row','showOn','all'),
      jsonb_build_object('id','s-local','template','local_stores','titleEn','Stores in your city','titleUr','آپ کے شہر کی دکانیں','visible',true,'layout','row','showOn','all'),
      jsonb_build_object('id','s-popular','template','product_showcase','source','popular','titleEn','Popular','titleUr','مقبول','visible',true,'layout','grid','showOn','all'),
      jsonb_build_object('id','s-nationwide','template','product_showcase','source','nationwide','titleEn','Shop Pakistan','titleUr','پورا پاکستان','visible',true,'layout','grid','showOn','all'),
      jsonb_build_object('id','s-new','template','product_showcase','source','new_arrivals','titleEn','New Arrivals','titleUr','نئی آمد','visible',true,'layout','grid','showOn','all'),
      jsonb_build_object('id','s-featured','template','featured_stores','titleEn','Featured Stores','titleUr','نمایاں دکانیں','visible',true,'layout','row','showOn','all'),
      jsonb_build_object('id','s-recent','template','recently_viewed','titleEn','Recently Viewed','titleUr','حال ہی میں دیکھا','visible',true,'layout','row','showOn','all')))),
 ('mobile_app', jsonb_build_object('bottomTabs', jsonb_build_array('home','categories','cart','orders','account'),'splashBackground','#FFFFFF',
    'note','Launcher icon, app name under the icon and package name change only with a new Android build.')),
 ('invoice_branding', jsonb_build_object('showLogo',true,'headerEn','Zahi Bazaar','footerEn','A Product of Zahi Tech. Thank you for shopping local.','showSellerDetails',true)),
 ('email_branding', jsonb_build_object('fromName','Zahi Bazaar','headerColor','#1649A5','footerEn','Zahi Bazaar — Shop Local. Shop Pakistan.')),
 ('notification_branding', jsonb_build_object('senderName','Zahi Bazaar','prefixEn','Zahi Bazaar:','prefixUr','زاہی بازار:'))
)
INSERT INTO config_versions (doc_key, version_no, status, data, note, published_at)
SELECT d.doc_key, v.n, v.status, d.data, v.note, CASE WHEN v.status = 'published' THEN now() END
  FROM docs d CROSS JOIN (VALUES (1, 'default', 'Protected factory default'), (2, 'published', 'Initial publish')) v(n, status, note)
 WHERE NOT EXISTS (SELECT 1 FROM config_versions c WHERE c.doc_key = d.doc_key);
