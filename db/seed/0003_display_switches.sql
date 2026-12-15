-- Show/hide switches for the parts of the website and the Android app (Super Admin → Feature Manager → "Website & app display").
-- Each can be turned off everywhere, or only on the website or only in the app (platform override). All start ON.
INSERT INTO feature_flags (key, enabled, description) VALUES
 ('show_topbar_message',   true, 'The "Shop Local. Shop Pakistan. · Cash on Delivery" line at the very top'),
 ('show_sell_link',        true, '"Sell on Zahi Bazaar" / Seller Center links and the app''s Seller Center entry'),
 ('show_rider_link',       true, 'Rider links on the website and the app''s Rider entry'),
 ('show_language_switch',  true, 'The English / اردو language button'),
 ('show_search',           true, 'The product search box'),
 ('show_city_picker',      true, 'The "Choose your city" picker'),
 ('show_category_menu',    true, 'The category bar (Grocery, Drinking Water, ...)'),
 ('show_login_button',     true, 'The Log in button (logged-in people keep their menu)'),
 ('show_cart_button',      true, 'The Cart button and Add to cart'),
 ('show_footer',           true, 'The website footer'),
 ('show_footer_admin_link',true, 'The "Admin" link in the website footer'),
 ('show_policy_links',     true, 'Terms / Privacy / Returns links in the footer'),
 ('show_home_banners',     true, 'Banners on the home page'),
 ('show_local_stores',     true, '"Shops in your city" on the home page')
ON CONFLICT (key) DO NOTHING;

UPDATE feature_flags f SET name_en = v.name_en, name_ur = v.name_ur, category = 'display', depends_on = '{}',
       allowed_scopes = '{platform}', sort_order = v.ord
FROM (VALUES
 ('show_topbar_message','Top line message','اوپر والا پیغام',1000),
 ('show_sell_link','Sell on Zahi Bazaar / Seller Center','دکان کھولیں',1010),
 ('show_rider_link','Rider link','رائیڈر',1020),
 ('show_language_switch','Language button','زبان کا بٹن',1030),
 ('show_search','Search box','تلاش',1040),
 ('show_city_picker','City picker','شہر منتخب کریں',1050),
 ('show_category_menu','Category bar','کیٹیگری بار',1060),
 ('show_login_button','Log in button','لاگ ان بٹن',1070),
 ('show_cart_button','Cart button','کارٹ بٹن',1080),
 ('show_footer','Website footer','نیچے والا حصہ',1090),
 ('show_footer_admin_link','Admin link in footer','ایڈمن لنک',1100),
 ('show_policy_links','Policy links','پالیسی لنکس',1110),
 ('show_home_banners','Home page banners','بینرز',1120),
 ('show_local_stores','Shops in your city (home)','آپ کے شہر کی دکانیں',1130)
) AS v(key, name_en, name_ur, ord)
WHERE f.key = v.key;
