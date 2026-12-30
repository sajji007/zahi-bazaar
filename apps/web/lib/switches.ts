// The On/Off switches in the owner's words: name, what stops when it is off, and the group it stands in.
export type Flag = { key: string; enabled: boolean; name_en: string | null; name_ur: string | null; description: string | null; category: string; depends_on: string[];
  not_built: string | null; needs?: string[] | null; dependents: string[]; allowed_scopes: string[]; overrides: { scope_type: string; scope_value: string; label: string; enabled: boolean }[] };

export const GROUPS: { key: string; title: string; note: string; icon: string; color: string }[] = [
  { key: 'use', title: 'Bazaar aur order', note: 'Kharidari, ada karna, naye account', icon: 'cart', color: '#FF7A1F' },
  { key: 'delivery', title: 'Delivery', note: 'Saman gahak tak kaise pohanche', icon: 'truck', color: '#C6E6FF' },
  { key: 'money', title: 'Commission aur hisab', note: 'Commission, raseed, manzoori, kharcha', icon: 'cash', color: '#BDF0D2' },
  { key: 'sellers', title: 'Dukaandar', note: 'Dukaan walon ko kya kya mile', icon: 'shop', color: '#BDF0D2' },
  { key: 'customer', title: 'Gahak ki sahulat', note: 'Chat, raaye, wapsi, madad', icon: 'heart', color: '#FFC3DC' },
  { key: 'marketing', title: 'Offer aur sale', note: 'Sale, coupon, numaya dukaanein', icon: 'tag', color: '#FFD12E' },
  { key: 'alerts', title: 'Mujhe kis baat ki khabar mile', note: 'Yeh ittila sirf aap aur aap ke staff ko aati hai', icon: 'bell', color: '#5B2BD9' },
  { key: 'display', title: 'Page par kya nazar aaye', note: 'Sirf dikhana ya chhupana, kaam nahi rukta', icon: 'grid', color: '#D9CCFF' },
  { key: 'seo', title: 'Google par nazar aana', note: 'Google mein Zahi Bazaar kaisa dikhe', icon: 'search', color: '#C6E6FF' },
  { key: 'system', title: 'System', note: 'Poore bazaar par asar', icon: 'lock', color: '#FFB78A' },
];
/** [group, name, what happens when it is off] */
export const SWITCH: Record<string, [string, string, string]> = {
  local_marketplace: ['use', 'Apne sheher ki kharidari', 'Sheher ki dukaanein aur un ka saman nazar nahi aayega'],
  nationwide_marketplace: ['use', 'Poore Pakistan ka saman', 'Doosre sheheron ka saman nazar nahi aayega'],
  official_store: ['use', 'Mera Official Store', 'Aap ki apni dukaan website aur app se chhup jayegi'],
  google_login: ['use', 'Google se login', 'Gahak ko Google ka button nazar nahi aayega. Email aur password chalta rahega'],
  customer_registration: ['use', 'Naye gahak ka account', 'Naya gahak account nahi bana sakega. Purane chalte rahenge'],
  cod: ['use', 'Cash on delivery', 'Gahak nakad par order nahi kar sakega'],
  bank_transfer: ['use', 'Bank transfer', 'Bank se ada karne ka tareeqa nazar nahi aayega'],
  online_payments: ['use', 'Online payment (JazzCash, card)', ''],
  guest_checkout: ['use', 'Baghair account order', ''],
  seller_self_delivery: ['delivery', 'Dukaan ki apni delivery', 'Dukaandar khud ghar tak nahi pohancha sakega'],
  store_pickup: ['delivery', 'Dukaan se khud uthana', 'Gahak ko sirf ghar par delivery milegi'],
  zahi_rider_network: ['delivery', 'Zahi rider', 'Zahi ke rider se delivery nahi hogi'],
  rider_registration: ['delivery', 'Rider ki darkhwast', 'Koi naya rider darkhwast nahi de sakega. Purane rider chalte rahenge'],
  courier_delivery: ['delivery', 'Courier (doosre sheher)', 'Courier se order nahi hoga'],
  live_gps_tracking: ['delivery', 'Rider naqshe par', 'Gahak rider ki jagah nahi dekh sakega'],
  seller_registration: ['sellers', 'Nayi dukaanon ka register hona', 'Naya dukaandar darkhwast nahi de sakega'],
  shop_look: ['sellers', 'Dukaan ka banner aur tasveerein', 'Dukaan ka banner, tasveerein, rang aur elaan chhup jayenge'],
  customer_block: ['sellers', 'Gahak ko rokna', 'Dukaandar kisi naye gahak ko nahi rok sakega. Pehle ke roke hue ruke rahenge'],
  seller_team: ['sellers', 'Dukaan ka staff', 'Dukaandar naya staff nahi laga sakega'],
  product_import: ['sellers', 'File se saman dalna', 'Aik sath bohat saman nahi dal sakega'],
  order_reminder: ['sellers', 'Order qabool karne ki yaad-dehani', 'Dukaandar order ka jawab na de to na us ka phone dobara bajega, na aap ko khabar hogi'],
  shop_summary: ['sellers', 'Dukaan ko roz raat ka khulasa', 'Dukaandaron ko raat ka khulasa nahi jayega'],
  seller_reports: ['sellers', 'Dukaan ki report', 'Dukaandar sale ki report nahi dekh sakega'],
  chat: ['customer', 'Gahak aur dukaan ki chat', 'Chat ka button chhup jayega. Pichli baatein mitti nahi'],
  product_reviews: ['customer', 'Saman par raaye', 'Gahak saman par raaye nahi de sakega'],
  seller_reviews: ['customer', 'Dukaan ko star dena', 'Gahak dukaan ko star nahi de sakega'],
  wishlist: ['customer', 'Pasand ki list', 'Saman baad ke liye nahi rakha ja sakega'],
  returns: ['customer', 'Wapsi ki darkhwast', 'Gahak nayi wapsi nahi maang sakega. Purani chalti rahengi'],
  customer_support: ['customer', 'Madad aur shikayat', 'Gahak shikayat nahi bhej sakega'],
  flash_sales: ['marketing', 'Flash sale', 'Chalti sale ruk jayegi aur asal qeemat lagegi'],
  coupons: ['marketing', 'Coupon', 'Coupon code kaam nahi karega'],
  featured_stores: ['marketing', 'Numaya dukaanein', 'Pehle page par numaya dukaanein nazar nahi aayengi'],
  referral_system: ['marketing', 'Dost ko lao', 'Naye dost par inaam nahi milega. Mile hue coupon chalte rahenge'], loyalty_program: ['marketing', 'Coins', 'Naye coins nahi milenge aur purane istemal nahi honge. On karne par wapas'],
  collect_coupons: ['marketing', 'Coupon jama karna', 'Coupon sirf code likh kar lagega'], bundle_deals: ['marketing', 'Koi bhi 3 lein', 'Dukaanon ki deal ruk jayegi, aam qeemat lagegi'], upcoming_sales: ['marketing', 'Aane wali sale', 'Sale shuru hone se pehle nazar nahi aayegi'],
  free_delivery_bar: ['marketing', 'Itna aur lein, delivery free', 'Cart ki patti chhup jayegi. Free delivery ka usool wahi rahega'], late_credit: ['marketing', 'Der par muawza', 'Der hone par coupon nahi milega'], price_protection: ['marketing', 'Qeemat giri to farq wapas', 'Farq ka coupon nahi milega'],
  commission_accounts: ['money', 'Commission bhejne ke account', 'Dukaandar ko nazar nahi aayega ke commission kahan bheje'],
  commission_receipt_required: ['money', 'Raseed ki tasveer zaroori', 'Dukaandar raseed ki tasveer ke baghair bhi likh sakta hai ke raqam bhej di'],
  commission_notice: ['money', 'Naye rate ki khabar dukaandar ko', 'Rate badalne par dukaandaron ko khabar nahi jayegi'],
  commission_history: ['money', 'Pehle ke commission rate', 'Purane rate ki list chhup jayegi. Record mitta nahi'],
  commission_split: ['money', 'Pakki kamai alag', 'Raste wale orders ka commission bhi kamai mein ginega'],
  second_approval: ['money', 'Doosre shakhs ki manzoori', 'Jo shakhs durusti ya payout banaye, wahi manzoor bhi kar sakega'],
  platform_costs: ['money', 'Kharcha aur asal munafa', 'Finance se kharcha aur munafa chhup jayega. Likha hua record rahega'],
  rider_pay: ['delivery', 'Rider ki fi delivery ujrat', 'Naye deliveries ki ujrat khud nahi likhi jayegi. Pehle ki likhi hui rahegi'],
  rider_cash_limit: ['delivery', 'Rider ke cash ki had', 'Rider ke paas jitna bhi cash ho, naya kaam milta rahega'],
  rider_auto_assign: ['delivery', 'Rider khud chunna', 'Har parcel ke liye rider aap khud chunenge'],
  product_photo_rule: ['sellers', 'Saman ki tasveer zaroori', 'Dukaandar baghair tasveer ke bhi saman bhej sakta hai'],
  product_sizes_form: ['sellers', 'Naye saman ke form mein size aur rang', 'Size aur rang sirf saman banne ke baad "Badlein" se dalenge'],
  admin_edit_products: ['sellers', 'Dukaan ka saman main theek karoon', 'Aap kisi dukaan ke saman ka naam, qism ya tafseel nahi badal sakenge'],
  admin_edit_shops: ['sellers', 'Dukaan ki maloomat main theek karoon', 'Aap dukaan ka naam, phone ya pata nahi badal sakenge'],
  one_trip: ['delivery', 'Kai dukaanein, aik chakkar', 'Har dukaan ki poori delivery fees lagegi'],
  follow_shops: ['customer', 'Dukaan ko follow karna', 'Follow ka button chhup jayega, nayi cheezon ki khabar ruk jayegi'], similar_items: ['customer', 'Is jaisi aur cheezein', 'Saman ke page se chhup jayengi'], price_alerts: ['customer', 'Qeemat kam hone ki khabar', 'Pasand ki cheez sasti ho to khabar nahi jayegi'],
  bulk_requests: ['customer', 'Zyada saman ka rate', 'Gahak naya rate nahi pooch sakega. Mana hua rate chalta rahega'], money_back_promise: ['customer', 'Paise wapas ka waada', 'Nishan chhup jayega. Wapsi ka usool wahi rahega'], warranty_info: ['customer', 'Warranty', 'Warranty nazar nahi aayegi'], pta_badge: ['customer', 'PTA approved', 'PTA ka nishan chhup jayega'],
  used_items: ['customer', 'Istemal shuda alag', 'Purane saman ka nishan aur chunao chhup jayega'], brand_price_filter: ['customer', 'Brand aur qeemat se dhoondna', 'Brand ke button chhup jayenge'], spec_table: ['customer', 'Tafseel ka table', 'Table chhup jayega'],
  verified_badge: ['sellers', '"Asli dukaan" ka nishan', 'Nishan kisi dukaan par nazar nahi aayega'], seller_agreement: ['sellers', 'Dukaan ka agreement', 'Nayi dukaan baghair dastkhat manzoor ho sakegi'], require_ntn: ['sellers', 'Tax ka hissa (NTN)', 'Dukaan se tax number nahi poocha jayega aur mahana tax list chhup jayegi'], clean_documents: ['sellers', 'Purane kaghaz khud mitana', 'Shanakhti card ki purani tasveerein mehfooz rahengi'],
  sponsored_products: ['marketing', 'Paise de kar upar aana', ''],
  alert_orders: ['alerts', 'Naya order', 'Kisi dukaan ke naye order ki khabar nahi aayegi'],
  alert_late_orders: ['alerts', 'Dukaan ne order ka jawab nahi diya', 'Khabar nahi aayegi'],
  alert_summary: ['alerts', 'Roz raat ka khulasa', 'Raat ko din bhar ka hisaab nahi aayega'],
  alert_new_sellers: ['alerts', 'Nayi dukaan ki darkhwast', 'Khabar nahi aayegi'],
  alert_riders: ['alerts', 'Rider ki darkhwast', 'Khabar nahi aayegi'],
  alert_seller_changes: ['alerts', 'Dukaan manzoor, band ya dobara khuli', 'Khabar nahi aayegi'],
  alert_mail: ['alerts', 'Email ki had qareeb ya poori', 'Khabar nahi aayegi, ginti Email aur Google ke page par nazar aati rahegi'],
  alert_deletes: ['alerts', 'Kuch hataya gaya (dukaan, saman, account)', 'Khabar nahi aayegi'],
  alert_products: ['alerts', 'Saman check ke intezar mein', 'Khabar nahi aayegi'],
  alert_returns: ['alerts', 'Wapsi ki darkhwast', 'Khabar nahi aayegi'],
  alert_support: ['alerts', 'Shikayat, madad, appeal', 'Khabar nahi aayegi'],
  alert_money: ['alerts', 'Dukaandar ne commission bheji', 'Khabar nahi aayegi'],
  alert_backup: ['alerts', 'Backup nahi hua', 'Khabar nahi aayegi'],
  alert_customers: ['alerts', 'Naya gahak', 'Khabar nahi aayegi'],
  show_topbar_message: ['display', 'Sab se upar wali line', 'Chhup jayegi'], show_search: ['display', 'Talash ka khana', 'Gahak talash nahi kar sakega'],
  show_city_picker: ['display', 'Sheher badalna', 'Sheher badalne ka khana chhup jayega'], show_language_switch: ['display', 'English / Urdu ka button', 'Chhup jayega'],
  show_login_button: ['display', 'Log in ka button', 'Naya aadmi log in nahi dhoond sakega'], show_cart_button: ['display', 'Cart ka button', 'Gahak saman cart mein nahi dal sakega'],
  show_home_banners: ['display', 'Pehle page ke banner', 'Aap ke banner ki jagah humari apni tasveerein aayengi'], show_shortcuts: ['display', 'Gol button (Deals, Official Store ...)', 'Chhup jayenge'],
  show_category_menu: ['display', 'Categories', 'Pehle page se chhup jayengi'], show_local_stores: ['display', 'Sheher ki dukaanein', 'Pehle page se chhup jayengi'], show_feed: ['display', 'Aap ke liye (sab se neeche ka saman)', 'Chhup jayega'],
  show_sell_link: ['display', 'Dukaan kholein ka link', 'Dukaandar ko link nazar nahi aayega'], show_rider_link: ['display', 'Rider ka link', 'Chhup jayega'],
  show_footer: ['display', 'Website ka nichla hissa', 'Chhup jayega'], show_policy_links: ['display', 'Policies ke link', 'Play Store ke liye Privacy ka link nazar aana zaroori hai'], show_footer_admin_link: ['display', 'Neeche Admin ka link', 'Aap ko /admin khud likhna hoga'],
  seo_texts: ['seo', 'Har page ka apna title', 'Google mein sab pages ka aik hi title aur text hoga'],
  seo_brand: ['seo', 'Brand ki maloomat', 'Google ko logo, Facebook, YouTube aur TikTok ka pata nahi bataya jayega'],
  seo_hide_shops: ['seo', 'Kuch dukaanein Google se chhupana', 'TEST Dukaan jaisi dukaanein bhi Google mein aa sakti hain'],
  push_notifications: ['system', 'Phone par notification', 'Kisi ke phone par ghanti nahi bajegi. Ghanti wali list chalti rahegi'],
  maintenance_mode: ['system', 'Dukaan thori der band (marammat)', ''],
  product_videos: ['system', 'Saman ki video', ''], franchise_features: ['system', 'Franchise', ''], future_integrations: ['system', 'Zahi POS se jorna', ''],
};
export const groupOf = (f: Flag) => SWITCH[f.key]?.[0] ?? (GROUPS.some((g) => g.key === f.category) ? f.category : 'system');
export const nameOf = (f: Flag) => SWITCH[f.key]?.[1] ?? f.name_en ?? f.key;
export const offText = (f: Flag) => SWITCH[f.key]?.[2] ?? '';

/** What the switches together mean: said plainly when customers could not finish an order. `fix` turns that switch the other way. */
export function healthCheck(list: Flag[]): { text: string; fix?: string; bad: boolean }[] {
  const on = (k: string) => !!list.find((f) => f.key === k)?.enabled, out: { text: string; fix?: string; bad: boolean }[] = [];
  if (on('maintenance_mode')) out.push({ text: 'Marammat wala switch on hai: koi gahak order nahi kar sakta.', fix: 'maintenance_mode', bad: true });
  if (!on('cod') && !on('bank_transfer') && !on('online_payments')) out.push({ text: 'Ada karne ka koi tareeqa on nahi: koi order nahi ho sakta.', fix: 'cod', bad: true });
  if (!['seller_self_delivery', 'store_pickup', 'zahi_rider_network', 'courier_delivery'].some(on)) out.push({ text: 'Delivery ka koi tareeqa on nahi: koi order nahi ho sakta.', fix: 'seller_self_delivery', bad: true });
  if (!on('show_cart_button')) out.push({ text: 'Cart ka button chhupa hua hai: gahak order nahi kar sakta.', fix: 'show_cart_button', bad: true });
  if (!on('customer_registration')) out.push({ text: 'Naye gahak account nahi bana sakte, aur order ke liye account lazmi hai.', fix: 'customer_registration', bad: true });
  if (!on('push_notifications')) out.push({ text: 'Phone ki notification band hai: naye order par ghanti nahi bajegi.', fix: 'push_notifications', bad: false });
  if (!on('alert_orders')) out.push({ text: 'Aap ko naye order ki khabar nahi milegi.', fix: 'alert_orders', bad: false });
  return out;
}
