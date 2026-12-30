-- SEO of zahi.pk (owner's wish, 30 Dec 2026): own titles for Google, hidden shops, brand information, and only the name Zahi Bazaar in public texts.
INSERT INTO feature_flags (key, enabled, description, name_en, name_ur, category, allowed_scopes, sort_order) VALUES
 ('seo_texts', true, 'Own title and description for every page in Google', 'Own texts for Google', 'گوگل کے لیے الگ عنوان', 'seo', '{}', 500),
 ('seo_brand', true, 'Tells Google that Zahi Bazaar is a brand: logo and social pages', 'Brand information for Google', 'گوگل کو برانڈ کی معلومات', 'seo', '{}', 510),
 ('seo_hide_shops', true, 'The shops on the list stay out of Google; they stay open on the website', 'Keep some shops out of Google', 'کچھ دکانیں گوگل سے چھپانا', 'seo', '{}', 520)
ON CONFLICT (key) DO NOTHING;

INSERT INTO setting_definitions (key, section, label_en, label_ur, help_en, value_type, constraints, default_value, allowed_scopes, is_public, requires_reauth, requires_app_build, sort_order) VALUES
 ('seo.home_title','seo','Home page title in Google','گوگل میں پہلے پیج کا عنوان','The blue line in Google. Best under 60 letters.','text','{"maxLength":90}','"Zahi Bazaar زاہی بازار | Online Shopping in Pakistan"','{}',false,false,false,10),
 ('seo.home_description','seo','Home page text in Google','گوگل میں پہلے پیج کی تفصیل','The grey lines under the title. Best under 160 letters.','text','{"maxLength":300}','"Zahi Bazaar (زاہی بازار) is Pakistan''s own online bazaar: grocery, mobiles, fashion, electronics and more, with cash on delivery. Shop Local. Shop Pakistan."','{}',false,false,false,20),
 ('seo.category_title','seo','Category title in Google','گوگل میں کیٹیگری کا عنوان','{name} becomes the English name, {urdu} the Urdu name of the category.','text','{"maxLength":120}','"{name} {urdu} | Online Shopping in Pakistan"','{}',false,false,false,30),
 ('seo.category_description','seo','Category text in Google','گوگل میں کیٹیگری کی تفصیل','{name} becomes the English name, {urdu} the Urdu name of the category.','text','{"maxLength":300}','"Shop {name} ({urdu}) online on Zahi Bazaar with cash on delivery. Shop Local. Shop Pakistan."','{}',false,false,false,40),
 ('seo.hidden_shops','seo','Shops kept out of Google','گوگل سے چھپی دکانیں','The last part of the shop''s address, with commas between: test-dukaan, another-shop','text','{"maxLength":1000}','"test-dukaan"','{}',false,false,false,50)
ON CONFLICT (key) DO NOTHING;

-- Only the factory texts (versions 1 and 2) are touched; what the owner has published himself stays as he wrote it.
UPDATE config_versions SET data = data || jsonb_build_object('company', 'Zahi Bazaar', 'ownership', 'Shop Local. Shop Pakistan.',
   'seo', (data->'seo') || jsonb_build_object('siteUrl', 'https://zahi.pk', 'description', 'Zahi Bazaar is a Pakistani online marketplace: shop from local stores in your city and from sellers across Pakistan.'),
   'social', (data->'social') || jsonb_build_object('facebook', 'https://www.facebook.com/zahibazaar', 'youtube', 'https://www.youtube.com/@zahibazaar', 'tiktok', 'https://www.tiktok.com/@zahibazaar'))
 WHERE doc_key = 'branding' AND status = 'published' AND version_no <= 2;
UPDATE config_versions SET data = data || jsonb_build_object('copyrightEn', '© Zahi Bazaar. All rights reserved.', 'ownershipLine', 'Shop Local. Shop Pakistan.')
 WHERE doc_key = 'website.footer' AND status = 'published' AND version_no <= 2;
UPDATE config_versions SET data = data || jsonb_build_object('footerEn', 'Thank you for shopping local.')
 WHERE doc_key = 'invoice_branding' AND status = 'published' AND version_no <= 2;
UPDATE config_versions SET data = data || jsonb_build_object('description', 'The official store of Zahi Bazaar.', 'descriptionUr', 'زاہی بازار کا آفیشل اسٹور۔')
 WHERE doc_key LIKE 'store:%' AND status = 'published' AND data->>'description' = 'The official store of Zahi Bazaar, a product of Zahi Tech.';
UPDATE stores SET description = 'The official store of Zahi Bazaar.' WHERE description = 'The official store of Zahi Bazaar, a product of Zahi Tech.';
