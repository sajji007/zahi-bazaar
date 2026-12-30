-- Switches and amounts for protection, reviews, help and the books. All of them can be changed in the admin.
INSERT INTO feature_flags (key, enabled, description, name_en, name_ur, category, allowed_scopes, sort_order) VALUES
 ('delivery_code_limit', true, 'After several wrong delivery codes the order is locked for some hours', 'Limit wrong delivery codes', 'غلط ڈیلیوری کوڈ کی حد', 'delivery', '{}', 700),
 ('failed_delivery_notice', true, 'The customer is told when a delivery is written as failed', 'Tell customer about failed delivery', 'ناکام ڈیلیوری کی خبر', 'delivery', '{}', 705),
 ('shop_failed_watch', true, 'A shop with many failed deliveries is shown for review', 'Watch shops with failed deliveries', 'بار بار ناکام ڈیلیوری پر نظر', 'sellers', '{}', 710),
 ('block_own_reviews', true, 'A shop''s own people cannot review its items', 'No reviews by the shop itself', 'اپنی دکان پر رائے نہیں', 'sellers', '{}', 715),
 ('payment_ref_check', true, 'The same transaction number cannot be reported twice', 'Check repeated transaction numbers', 'ایک ہی رسید نمبر دوبارہ نہیں', 'money', '{}', 720),
 ('balance_sheet', true, 'What the business owns and owes, and where the cash of a month went', 'Balance sheet and cash flow', 'بیلنس شیٹ', 'money', '{}', 725),
 ('ticket_priority', true, 'Help requests have an urgency, the most urgent stands first', 'Urgency of help requests', 'شکایت کی اہمیت', 'customer', '{}', 730),
 ('stock_alerts', true, 'A customer can ask to be told when an item is back', 'Tell me when it is back', 'واپس آنے پر بتائیں', 'customer', '{}', 735),
 ('compare_items', true, 'Up to three items side by side', 'Compare items', 'چیزوں کا موازنہ', 'customer', '{}', 740),
 ('address_edit', true, 'A saved address can be corrected', 'Correct a saved address', 'پتہ درست کرنا', 'customer', '{}', 745),
 ('review_reply_shown', true, 'The answer of the shop stands under a review', 'Shop''s answer under reviews', 'رائے پر دکان کا جواب', 'customer', '{}', 750),
 ('alert_reviews', true, 'Somebody reported a review', 'Reported reviews', 'رائے کی شکایت', 'alerts', '{}', 490),
 ('alert_system', true, 'A background job failed for good', 'System problems', 'سسٹم کا مسئلہ', 'alerts', '{}', 495)
ON CONFLICT (key) DO NOTHING;

INSERT INTO setting_definitions (key, section, label_en, label_ur, help_en, value_type, constraints, default_value, allowed_scopes, is_public, requires_reauth, requires_app_build, sort_order) VALUES
 ('delivery.code_tries','delivery','Wrong delivery codes allowed','غلط ڈیلیوری کوڈ کی اجازت','After this many the order is locked for 6 hours. Works when the switch is on.','integer','{"min":3,"max":20}','5','{}',false,false,false,320),
 ('seller.failed_flag_count','seller','Failed deliveries in 30 days before a warning','30 دن میں ناکام ڈیلیوری کی حد','A shop with this many is shown to you for review. Works when the switch is on.','integer','{"min":1,"max":50}','3','{}',false,false,false,310)
ON CONFLICT (key) DO NOTHING;
