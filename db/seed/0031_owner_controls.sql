-- Switches and amounts for the owner's controls of 30 Dec 2026. Rs 100 per delivery is the rate he approved on 28 Dec 2026.
-- What would stop or change something that works today starts Off; he switches it on himself.
INSERT INTO feature_flags (key, enabled, description, name_en, name_ur, category, allowed_scopes, sort_order) VALUES
 ('commission_accounts', true, 'Shops see where to send their commission', 'Accounts for commission', 'کمیشن کے اکاؤنٹ', 'money', '{}', 600),
 ('commission_receipt_required', false, 'A shop cannot report a payment without a picture of the receipt', 'Receipt is needed', 'رسید ضروری', 'money', '{}', 605),
 ('commission_notice', true, 'Shops are told about a new commission rate', 'Tell shops about new rates', 'نئے کمیشن کی خبر', 'money', '{}', 610),
 ('commission_history', true, 'All earlier rates on the commission page', 'Commission history', 'پرانے ریٹ', 'money', '{}', 615),
 ('commission_split', true, 'Delivered earnings apart from orders still on the way', 'Delivered and on the way apart', 'پہنچا ہوا اور راستے والا الگ', 'money', '{}', 620),
 ('second_approval', true, 'A correction or a payout needs a second person', 'Second person approves', 'دوسرے شخص کی منظوری', 'money', '{}', 625),
 ('platform_costs', true, 'Running costs and the real profit of each month', 'Costs and profit', 'خرچہ اور منافع', 'money', '{}', 630),
 ('rider_pay', true, 'Every delivery is written to the rider''s pay', 'Rider pay per delivery', 'رائیڈر کی فی ڈیلیوری اجرت', 'delivery', '{}', 640),
 ('rider_cash_limit', false, 'A rider with too much cash gets no new work until it is handed in', 'Cash limit of riders', 'رائیڈر کے کیش کی حد', 'delivery', '{}', 645),
 ('rider_auto_assign', false, 'A parcel that is ready goes to a rider on duty by itself', 'Choose the rider by itself', 'رائیڈر خود چننا', 'delivery', '{}', 650),
 ('product_photo_rule', false, 'An item needs a number of photos before it can go live', 'Photos are needed', 'تصویر ضروری', 'sellers', '{}', 660),
 ('product_sizes_form', true, 'Sizes and colours in the form for a new item', 'Sizes in the new item form', 'سائز اور رنگ فارم میں', 'sellers', '{}', 665),
 ('admin_edit_products', true, 'Staff correct name, category and text of a shop''s item; the shop is told', 'Correct items of shops', 'دکان کے سامان کی درستی', 'sellers', '{}', 670),
 ('admin_edit_shops', true, 'Staff correct name, phone and address of a shop; the shop is told', 'Correct shop details', 'دکان کی معلومات کی درستی', 'sellers', '{}', 675),
 ('alert_backup', true, 'A backup failed, or none was made for some days', 'Backup problems', 'بیک اپ کا مسئلہ', 'alerts', '{}', 485)
ON CONFLICT (key) DO NOTHING;

INSERT INTO setting_definitions (key, section, label_en, label_ur, help_en, value_type, constraints, default_value, allowed_scopes, is_public, requires_reauth, requires_app_build, sort_order) VALUES
 ('rider.pay_per_delivery','delivery','Rider pay for one delivery','ایک ڈیلیوری پر رائیڈر کی اجرت','For every parcel that arrives. A rider can have his own amount under Finance, Rider ki ujrat.','money','{"min":0,"max":100000}','10000','{}',false,true,false,300),
 ('rider.cash_limit','delivery','Cash a rider may hold','رائیڈر کے پاس زیادہ سے زیادہ کیش','Works when the switch is on. A rider can have his own limit under Finance, Rider ki ujrat.','money','{"min":0,"max":50000000}','1000000','{}',false,false,false,310),
 ('product.min_photos','product','Photos an item needs','سامان کی کم سے کم تصویریں','Works when the switch is on.','integer','{"min":1,"max":8}','1','{}',true,false,false,300),
 ('commission.notice_days','commission','Days of notice before a new rate','نئے ریٹ سے کتنے دن پہلے خبر','The start day the commission page proposes.','duration_days','{"min":0,"max":60}','7','{}',false,false,false,300),
 ('backup.retries','backup','Tries again after a failed step','ناکام قدم کی دوبارہ کوشش','The Windows app tries a step this many times more before it gives up.','integer','{"min":0,"max":10}','4','{}',false,false,false,300),
 ('backup.alert_days','backup','Tell me after days without a backup','اتنے دن بیک اپ نہ ہو تو بتائیں','0 = never.','duration_days','{"min":0,"max":30}','3','{}',false,false,false,310),
 ('financial.expense_categories','financial','Kinds of costs','خرچے کی قسمیں','With commas between.','text','{"maxLength":600}','"Internet aur server, Ads, Phone aur SMS, Packing, Petrol, Fees aur tax, Deegar"','{}',false,false,false,300)
ON CONFLICT (key) DO NOTHING;

-- Only Zahi Bazaar is named: the owner's own store still carried the old company name. A name he typed himself is left alone.
UPDATE sellers SET business_name = 'Zahi Bazaar Official Store' WHERE id = 'a0000000-0000-4000-8000-000000000001' AND business_name = 'Zahi Tech (platform-owned store)';
