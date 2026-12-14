-- Zahi Bazaar base seed data (safe to run once after migrations; idempotent via ON CONFLICT)
-- Cities are DATA, not code: everything here can be changed from Super Admin.

-- ---------------------------------------------------------------- roles
INSERT INTO roles (code, name_en, name_ur, requires_mfa) VALUES
 ('super_admin',   'Super Admin',            'سپر ایڈمن', true),
 ('admin_staff',   'Operations Staff',       'آپریشنز اسٹاف', false),
 ('finance',       'Finance Officer',        'فنانس آفیسر', true),
 ('city_manager',  'City Manager',           'سٹی منیجر', false),
 ('support_agent', 'Support Agent',          'سپورٹ ایجنٹ', false),
 ('seller_owner',  'Seller Owner',           'دکان مالک', false),
 ('seller_manager','Seller Manager',         'دکان منیجر', false),
 ('seller_catalog','Seller Catalog Staff',   'کیٹلاگ اسٹاف', false),
 ('seller_delivery','Seller Delivery Staff', 'ڈیلیوری اسٹاف', false),
 ('rider',         'Zahi Rider',             'زاہی رائیڈر', false),
 ('customer',      'Customer',               'کسٹمر', false)
ON CONFLICT (code) DO NOTHING;

INSERT INTO permissions (code, description) VALUES
 ('geo.manage','Manage provinces, districts, cities, areas and delivery zones'),
 ('city.manage','Change city activation and operational switches'),
 ('flags.manage','Enable or disable feature flags'),
 ('branding.manage','Manage branding drafts and publishing'),
 ('seo.manage','Manage SEO metadata'),
 ('sellers.view','View seller records'),
 ('sellers.verify','Approve, reject or suspend sellers'),
 ('sellers.create','Create seller accounts manually'),
 ('sellers.manage_catalog','Manage products on behalf of a seller (audited)'),
 ('documents.view','View private verification documents'),
 ('products.moderate','Approve or reject product listings'),
 ('categories.manage','Manage categories and brands'),
 ('orders.view_all','View orders'),
 ('orders.manage','Change order status on behalf of sellers'),
 ('shipments.manage','Book couriers, assign riders'),
 ('couriers.manage','Manage courier providers and rates'),
 ('riders.manage','Manage Zahi riders'),
 ('commission.manage','Manage commission rules'),
 ('finance.view','View ledger and financial reports'),
 ('finance.adjust.request','Request manual financial adjustments'),
 ('finance.adjust.approve','Approve manual financial adjustments'),
 ('settlements.manage','Create and pay settlements, verify commission payments'),
 ('refunds.approve','Approve refunds'),
 ('coupons.manage','Manage coupons and promotions'),
 ('support.handle','Handle support tickets'),
 ('staff.manage','Manage staff accounts and roles'),
 ('reports.view','View reports'),
 ('backups.view','View backup status'),
 ('backups.manage','Request backups and restore tests'),
 ('audit.view','View audit and security logs'),
 ('system.health.view','View system health'),
 ('legal.manage','Edit legal page templates'),
 ('fraud.review','Review fraud flags')
ON CONFLICT (code) DO NOTHING;

-- super_admin gets everything
INSERT INTO role_permissions (role_code, permission_code)
  SELECT 'super_admin', code FROM permissions ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_code, permission_code) VALUES
 ('admin_staff','sellers.view'),('admin_staff','sellers.verify'),('admin_staff','sellers.create'),
 ('admin_staff','products.moderate'),('admin_staff','orders.view_all'),('admin_staff','orders.manage'),
 ('admin_staff','shipments.manage'),('admin_staff','support.handle'),('admin_staff','reports.view'),
 ('admin_staff','categories.manage'),('admin_staff','sellers.manage_catalog'),
 ('finance','finance.view'),('finance','finance.adjust.request'),('finance','finance.adjust.approve'),
 ('finance','settlements.manage'),('finance','refunds.approve'),('finance','reports.view'),('finance','orders.view_all'),
 ('city_manager','sellers.view'),('city_manager','sellers.verify'),('city_manager','sellers.create'),
 ('city_manager','products.moderate'),('city_manager','orders.view_all'),('city_manager','orders.manage'),
 ('city_manager','shipments.manage'),('city_manager','riders.manage'),('city_manager','geo.manage'),
 ('city_manager','coupons.manage'),('city_manager','support.handle'),('city_manager','reports.view'),
 ('city_manager','settlements.manage'),('city_manager','finance.view'),('city_manager','documents.view'),
 ('support_agent','support.handle'),('support_agent','orders.view_all'),('support_agent','sellers.view')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------- geography
INSERT INTO countries (code, name_en, name_ur) VALUES ('PK','Pakistan','پاکستان') ON CONFLICT (code) DO NOTHING;
INSERT INTO provinces (country_id, name_en, name_ur)
  SELECT id, 'Punjab', 'پنجاب' FROM countries WHERE code = 'PK' ON CONFLICT DO NOTHING;
INSERT INTO districts (province_id, name_en, name_ur)
  SELECT p.id, 'Bahawalpur', 'بہاولپور' FROM provinces p JOIN countries c ON c.id = p.country_id
   WHERE c.code = 'PK' AND p.name_en = 'Punjab' ON CONFLICT DO NOTHING;

-- City 1: Khairpur Tamewali — pilot launch preparation, seller registration ON.
-- Checkout stays OFF until delivery + operational settings are confirmed in Super Admin.
INSERT INTO cities (district_id, slug, name_en, name_ur, launch_state, is_visible, seller_registration,
                    customer_registration, local_shopping, seller_self_delivery, zahi_rider_service,
                    nationwide_outbound, nationwide_inbound, store_pickup, checkout_enabled, sort_order)
  SELECT d.id, 'khairpur-tamewali', 'Khairpur Tamewali', 'خیرپور ٹامیوالی', 'pilot_preparation', true, true,
         true, true, true, false, false, false, true, false, 1
    FROM districts d WHERE d.name_en = 'Bahawalpur'
ON CONFLICT (slug) DO NOTHING;

INSERT INTO cities (district_id, slug, name_en, name_ur, launch_state, is_visible, seller_registration, sort_order)
  SELECT d.id, 'bahawalpur', 'Bahawalpur', 'بہاولپور', 'coming_soon', true, false, 2
    FROM districts d WHERE d.name_en = 'Bahawalpur'
ON CONFLICT (slug) DO NOTHING;

INSERT INTO cities (district_id, slug, name_en, name_ur, launch_state, is_visible, seller_registration, sort_order)
  SELECT d.id, 'hasilpur', 'Hasilpur', 'حاصلپور', 'coming_soon', true, false, 3
    FROM districts d WHERE d.name_en = 'Bahawalpur'
ON CONFLICT (slug) DO NOTHING;

-- ---------------------------------------------------------------- feature flags (section 53 defaults)
INSERT INTO feature_flags (key, enabled, description) VALUES
 ('local_marketplace',     true,  'Local city marketplace'),
 ('nationwide_marketplace',true,  'Shop Pakistan browsing of nationwide products'),
 ('seller_registration',   true,  'New seller sign-ups'),
 ('customer_registration', true,  'New customer sign-ups'),
 ('seller_self_delivery',  true,  'Seller-managed local delivery'),
 ('zahi_rider_network',    false, 'Optional Zahi rider network'),
 ('courier_delivery',      false, 'Nationwide courier checkout (manual courier management stays available to admins)'),
 ('store_pickup',          true,  'Store pickup'),
 ('online_payments',       false, 'JazzCash / Easypaisa / card gateways'),
 ('cod',                   true,  'Cash on Delivery'),
 ('bank_transfer',         false, 'Bank transfer with manual verification'),
 ('product_videos',        false, 'Product video uploads'),
 ('reviews',               true,  'Product and seller reviews'),
 ('chat',                  false, 'Customer-seller chat'),
 ('referral_system',       false, 'Referral program'),
 ('loyalty_program',       false, 'Loyalty points'),
 ('sponsored_products',    false, 'Paid sponsored listings'),
 ('franchise_features',    false, 'City franchise operations'),
 ('future_integrations',   false, 'Zahi POS / ZDM / Khata integrations'),
 ('guest_checkout',        false, 'Checkout without an account'),
 ('live_gps_tracking',     false, 'Live rider GPS tracking'),
 ('flash_sales',           true,  'Flash sales'),
 ('coupons',               true,  'Coupons')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------- verification requirements
INSERT INTO verification_requirements (doc_type, label_en, label_ur, is_required) VALUES
 ('cnic_front','CNIC front','شناختی کارڈ (سامنے)', true),
 ('cnic_back','CNIC back','شناختی کارڈ (پیچھے)', true),
 ('shop_photo','Shop photo','دکان کی تصویر', false)
ON CONFLICT (doc_type) DO NOTHING;

-- ---------------------------------------------------------------- categories
INSERT INTO categories (slug, name_en, name_ur, returns_allowed, return_window_days, sort_order) VALUES
 ('grocery','Grocery','کریانہ', false, 0, 1),
 ('drinking-water','Drinking Water','پینے کا پانی', false, 0, 2),
 ('food','Food & Restaurants','کھانا', false, 0, 3),
 ('mobiles','Mobiles & Accessories','موبائل', true, 7, 4),
 ('electronics','Electronics','الیکٹرانکس', true, 7, 5),
 ('fashion','Fashion','فیشن', true, 7, 6),
 ('home-kitchen','Home & Kitchen','گھر اور کچن', true, 7, 7),
 ('health-beauty','Health & Beauty','صحت اور خوبصورتی', false, 0, 8),
 ('baby-kids','Baby & Kids','بچے', true, 7, 9),
 ('books-stationery','Books & Stationery','کتابیں اور اسٹیشنری', true, 7, 10)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (slug, name_en, name_ur, is_prohibited, is_active, sort_order) VALUES
 ('prohibited-weapons','Weapons (prohibited)','اسلحہ (ممنوع)', true, false, 999),
 ('prohibited-drugs','Drugs & narcotics (prohibited)','منشیات (ممنوع)', true, false, 999)
ON CONFLICT (slug) DO NOTHING;

-- ---------------------------------------------------------------- courier providers
INSERT INTO courier_providers (code, name, integration, cod_supported) VALUES
 ('manual','Manual courier booking','manual', true)
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------- default commission (changeable in Super Admin)
INSERT INTO commission_rules (scope, calc_type, rate_bps, note)
  SELECT 'platform','percentage', 500, 'Platform default 5% of eligible product value (excludes shipping)'
   WHERE NOT EXISTS (SELECT 1 FROM commission_rules WHERE scope = 'platform');

-- ---------------------------------------------------------------- platform ledger accounts
INSERT INTO financial_accounts (code, name, type, owner_type) VALUES
 ('platform:cash','Platform cash and bank','asset','platform'),
 ('platform:commission_revenue','Commission revenue','revenue','platform'),
 ('platform:delivery_revenue','Delivery revenue (rider/courier shipping charged)','revenue','platform'),
 ('platform:delivery_expense','Delivery expense (courier cost, rider pay)','expense','platform'),
 ('platform:discount_expense','Platform-funded discounts and subsidies','expense','platform'),
 ('platform:refund_expense','Platform-funded refunds','expense','platform'),
 ('platform:customer_refunds_payable','Refunds owed to customers','liability','platform'),
 ('platform:adjustments','Authorized manual adjustments','equity','platform')
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------- branding default (ZAHI BAZAAR)
INSERT INTO config_versions (doc_key, version_no, status, data, note)
SELECT 'branding', 1, 'default', jsonb_build_object(
  'brandName','Zahi Bazaar',
  'shortName','ZB',
  'brandNameUr','زاہی بازار',
  'wordmark','ZAHI BAZAAR',
  'company','Zahi Tech',
  'ownership','A Product of Zahi Tech',
  'taglineEn','Shop Local. Shop Pakistan.',
  'taglineUr','ایک بازار، پورا پاکستان',
  'logoKey', '/brand/zahi-bazaar-logo-transparent.png',
  'logoSquareKey', '/brand/zahi-bazaar-logo-square-1024.png',
  'faviconKey', '/brand/favicon.ico',
  'colors', jsonb_build_object('primary','#1649A5','navy','#10254C','white','#FFFFFF','lightGrey','#F3F5F8','promo','#E87918'),
  'typography', jsonb_build_object('latin','Inter','urdu','Noto Nastaliq Urdu','baseSizePx',16),
  'productCardStyle','standard',
  'social', jsonb_build_object('facebook',null,'instagram',null,'tiktok',null,'youtube',null,'whatsapp',null),
  'contact', jsonb_build_object('phone',null,'email',null,'address','Khairpur Tamewali, Punjab, Pakistan'),
  'seo', jsonb_build_object('title','Zahi Bazaar — Shop Local. Shop Pakistan.',
                            'description','Zahi Bazaar is a Pakistani online marketplace: shop from local stores in your city and from sellers across Pakistan. A Product of Zahi Tech.',
                            'siteUrl','https://bazaar.zahi.pk'),
  'appNames', jsonb_build_object('android','Zahi Bazaar','seller','Zahi Bazaar Seller Center','admin','Zahi Bazaar Admin',
                                 'cityManager','Zahi Bazaar City Manager','delivery','Zahi Bazaar Delivery',
                                 'local','Zahi Bazaar Local','nationwide','Zahi Bazaar Pakistan')
), 'Official Zahi Bazaar branding (protected default)'
WHERE NOT EXISTS (SELECT 1 FROM config_versions WHERE doc_key = 'branding' AND status = 'default');

INSERT INTO config_versions (doc_key, version_no, status, data, note, published_at)
SELECT 'branding', 2, 'published', data, 'Initial publish of default branding', now() FROM config_versions
 WHERE doc_key = 'branding' AND status = 'default'
   AND NOT EXISTS (SELECT 1 FROM config_versions WHERE doc_key = 'branding' AND status = 'published');

-- ---------------------------------------------------------------- homepage sections (global defaults)
INSERT INTO homepage_sections (kind, title_en, title_ur, sort_order)
SELECT * FROM (VALUES
 ('banners', NULL, NULL, 10),
 ('categories','Categories','کیٹیگریز', 20),
 ('flash_sale','Flash Sale','فلیش سیل', 30),
 ('local_stores','Stores in your city','آپ کے شہر کی دکانیں', 40),
 ('popular','Popular','مقبول', 50),
 ('nationwide','Shop Pakistan','پورا پاکستان', 60),
 ('new_arrivals','New Arrivals','نئی آمد', 70),
 ('free_delivery','Free Delivery','مفت ڈیلیوری', 80),
 ('featured_sellers','Featured Sellers','نمایاں دکاندار', 90),
 ('recently_viewed','Recently Viewed','حال ہی میں دیکھا', 100)
) AS v(kind, title_en, title_ur, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM homepage_sections);

-- ---------------------------------------------------------------- legal templates (DRAFTS — need owner + lawyer review)
INSERT INTO legal_pages (slug, title_en, title_ur, body_en) VALUES
 ('terms','Terms and Conditions','شرائط و ضوابط','DRAFT TEMPLATE — requires review by Zahi Tech and a qualified lawyer before launch.'),
 ('privacy','Privacy Policy','پرائیویسی پالیسی','DRAFT TEMPLATE — requires review by Zahi Tech and a qualified lawyer before launch.'),
 ('seller-agreement','Seller Agreement','سیلر معاہدہ','DRAFT TEMPLATE — requires review by Zahi Tech and a qualified lawyer before launch.'),
 ('returns','Return and Refund Policy','واپسی اور رقم کی واپسی','DRAFT TEMPLATE — requires review by Zahi Tech and a qualified lawyer before launch.'),
 ('delivery','Delivery Policy','ڈیلیوری پالیسی','DRAFT TEMPLATE — requires review by Zahi Tech and a qualified lawyer before launch.'),
 ('prohibited-products','Prohibited Products Policy','ممنوعہ اشیاء','DRAFT TEMPLATE — requires review by Zahi Tech and a qualified lawyer before launch.'),
 ('complaints','Complaint Procedure','شکایت کا طریقہ','DRAFT TEMPLATE — requires review by Zahi Tech and a qualified lawyer before launch.'),
 ('account-deletion','Account Deletion','اکاؤنٹ ختم کرنا','DRAFT TEMPLATE — requires review by Zahi Tech and a qualified lawyer before launch.'),
 ('data-retention','Data Retention','ڈیٹا محفوظ رکھنے کی پالیسی','DRAFT TEMPLATE — requires review by Zahi Tech and a qualified lawyer before launch.')
ON CONFLICT (slug) DO NOTHING;
