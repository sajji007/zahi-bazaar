import 'package:flutter/material.dart';
import '../api.dart';
import '../demo.dart';
import '../flags.dart';
import '../main.dart';
import '../place.dart';
import '../root.dart';
import '../widgets.dart';
import 'browse.dart';
import 'more.dart';
import 'offers.dart';
import 'orders.dart';
import 'product.dart';
import 'shop_server.dart';
import 'store.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<dynamic> cities = [], cats = [], popular = [], sale = [], flash = [];
  int page = 1;
  bool more = false, adding = false;
  Map<String, dynamic>? home;
  String? error;
  bool loading = true;

  bool get ur => isUrdu(context);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    if (!mounted) return;
    setState(() { loading = true; error = null; });
    final api = Api.instance;
    try {
      cities = (await api.call('GET', '/cities'))['cities'] as List;
      if (api.city != null) {
        Place.instance.refresh();
        final r = await Future.wait<dynamic>([
          api.call('GET', '/home'), api.call('GET', '/categories'), api.call('GET', '/search?sort=popular&limit=24'), api.call('GET', '/search?onSale=1&limit=12')]);
        home = r[0] as Map<String, dynamic>;
        cats = (r[1]['categories'] as List).where((c) => c['parent_id'] == null).toList();
        popular = r[2]['items'] as List;
        sale = r[3]['items'] as List;
        more = r[2]['hasMore'] == true;
        page = 1;
        flash = home!['flashEndsAt'] == null ? [] : (await api.call('GET', '/search?flash=1&limit=12'))['items'] as List;
      }
    } catch (e) {
      if (mounted) error = friendlyError(e, ur: ur);
    }
    if (mounted) setState(() => loading = false);
  }

  /// The next 24 items, asked for when the reader gets near the end.
  Future<void> _next() async {
    if (!more || adding) return;
    adding = true;
    try {
      final r = await Api.instance.call('GET', '/search?sort=popular&limit=24&page=${page + 1}');
      final have = {for (final p in popular) p['id']};
      if (mounted) setState(() { page++; popular = [...popular, ...(r['items'] as List).where((p) => !have.contains(p['id']))]; more = r['hasMore'] == true; });
    } catch (_) {
      more = false; // pulling down loads everything again
    }
    adding = false;
  }

  Future<void> _startDemo() async {
    await Api.instance.setDemo(true);
    final list = (await Api.instance.call('GET', '/cities'))['cities'] as List;
    final kpt = list.firstWhere((c) => c['launch_state'] != 'coming_soon', orElse: () => list.first);
    await Api.instance.setCity(kpt['slug'] as String, kpt['id'] as String);
  }

  /// First start: choose a city. The trying-out tools show only in test builds.
  Widget _welcome() => ListView(padding: const EdgeInsets.all(16), children: [
        Panel(
            padding: EdgeInsets.zero,
            child: Column(children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(18, 18, 18, 20),
                child: Column(children: [
                  Image.asset('assets/brand/zahi-bazaar-logo-256.png', width: 84, height: 84),
                  const SizedBox(height: 8),
                  Text(ur ? 'زاہی بازار میں خوش آمدید' : 'Welcome to Zahi Bazaar', textAlign: TextAlign.center, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Text(ur ? 'اپنا شہر چنیں تاکہ آپ کے قریب کی دکانیں نظر آئیں۔' : 'Choose your city to see the shops near you.', textAlign: TextAlign.center, style: const TextStyle(color: zbSoft)),
                  const SizedBox(height: 14),
                  const FindMeButton(close: false),
                  const SizedBox(height: 14),
                  if (loading) const Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator()),
                  for (final c in cities)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: SizedBox(
                          width: double.infinity,
                          child: FilledButton(
                              style: FilledButton.styleFrom(backgroundColor: zbSun, foregroundColor: zbNavy),
                              onPressed: () => Api.instance.setCity(c['slug'] as String, c['id'] as String),
                              child: Text('${ur ? c['name_ur'] : c['name_en']}${c['launch_state'] == 'coming_soon' ? (ur ? ' · جلد آ رہا ہے' : ' · Coming soon') : ''}'))),
                    ),
                ]),
              ),
            ])),
        if (error != null) ...[Note(error!, bad: true), FilledButton(onPressed: _load, child: Text(ur ? 'دوبارہ کوشش کریں' : 'Try again'))],
        if (devTools && !Demo.instance.on.value) ...[
          const SizedBox(height: 12),
          OutlinedButton(onPressed: _startDemo, child: Text(ur ? 'ڈیمو شروع کریں' : 'Start demo')),
          if (wifiTools) const SizedBox(height: 8),
          if (wifiTools) OutlinedButton(onPressed: () => go(context, const ShopServerScreen()), child: Text(ur ? 'دکان کے سرور سے جڑیں (وائی فائی)' : 'Connect to your shop server (WiFi)')),
        ],
      ]);

  /// The owner's banners, or our own three slides until he has added some.
  Widget _front(String city) {
    final banners = ((home?['banners'] as List?) ?? []).cast<Map<String, dynamic>>();
    final w = MediaQuery.sizeOf(context).width;
    final pic = (w * .4).clamp(130, 260).toDouble(), words = MediaQuery.textScalerOf(context).scale(ur ? 150 : 118);
    final tall = words + 130;
    // one of our own slides: a solid colour, big words and one 3D picture (the same as on the website)
    Widget own(String art, Color back, String title, String line, String button, VoidCallback f) {
      final light = back.computeLuminance() < .25, ink = light ? Colors.white : zbNavy;
      Widget picture = Image.asset('assets/art/$art.webp', width: pic, height: pic, fit: BoxFit.contain, excludeFromSemantics: true);
      if (art == 'scooter' && !ur) picture = Transform.flip(flipX: true, child: picture);
      return Container(
        margin: const EdgeInsets.symmetric(horizontal: 14),
        decoration: BoxDecoration(color: back, borderRadius: BorderRadius.circular(30)),
        clipBehavior: Clip.antiAlias,
        child: Stack(children: [
          PositionedDirectional(end: 6, bottom: 2, child: picture),
          PositionedDirectional(start: 22, end: 18, top: ur ? 12 : 20, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: ink, fontSize: ur ? 25 : 32, height: ur ? 1.8 : 1.05, letterSpacing: ur ? 0 : -.8, fontWeight: FontWeight.w800)),
            Text(line, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: ink.withValues(alpha: .85), fontSize: 14.5, height: ur ? 1.9 : 1.7)),
          ])),
          PositionedDirectional(start: 22, bottom: 30, child: FilledButton(
              style: FilledButton.styleFrom(backgroundColor: light ? Colors.white : zbNavy, foregroundColor: light ? zbNavy : Colors.white, minimumSize: const Size(64, 44), padding: const EdgeInsets.symmetric(horizontal: 20)), onPressed: f, child: Text(button))),
        ]),
      );
    }
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Slider2(
        key: ValueKey('${banners.length}$ur'),
        height: banners.isEmpty ? tall : ((w - 32) * .4).clamp(120, 320).toDouble(),
        children: banners.isNotEmpty ? [for (final b in banners) Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Semantics(
              label: pickText(context, b['alt_en'] ?? (ur ? 'پیشکش' : 'Offer'), b['alt_ur']), button: b['link_url'] != null,
              child: Material(borderRadius: BorderRadius.circular(16), clipBehavior: Clip.antiAlias, color: Colors.white,
                  child: InkWell(onTap: b['link_url'] == null ? null : () => _openBanner('${b['link_url']}'), child: SizedBox.expand(child: ProductImage(b['image_key'] as String?))))))]
            : [
                own('scooter', Colors.white, ur ? '$city کا بازار، گھر بیٹھے' : "$city's bazaar comes home", ur ? 'کپڑے، کریانہ، موبائل: جانی پہچانی دکانوں سے' : 'Clothes, groceries, mobiles: shops you know',
                    ur ? 'خریداری شروع کریں' : 'Start shopping', () => RootScreen.tab.value = RootScreen.categories),
                own('tag', zbSun, ur ? 'سامان دروازے پر، پیسے تب ہی' : 'Pay when it reaches your door', ur ? 'دیکھیں، لیں، پھر نقد ادا کریں' : 'See it, take it, then pay in cash',
                    ur ? 'نیا سامان دیکھیں' : 'See new items', () => go(context, const BrowseScreen(newest: true))),
                if (Flags.instance.on('show_sell_link')) own('shop', const Color(0xFF2F5BFF), ur ? 'آپ کی دکان، پورے شہر کے سامنے' : 'Your shop, open to the whole city', ur ? 'سامان ڈالیں، آرڈر فون پر لیں' : 'Add items, take orders on your phone',
                    ur ? 'اپنی دکان کھولیں' : 'Open your shop', () => openWorkApp(context, 'seller')),
              ],
      ),
    );
  }

  /// A banner that points to an item, shop, category or search opens inside the app; anything else in the browser.
  void _openBanner(String link) {
    final u = Uri.tryParse(link);
    if (u == null) return;
    final ours = !u.hasScheme || u.host == Uri.parse(buildApiUrl).host, s = u.pathSegments;
    if (ours && s.length == 2 && s.first == 'p') { go(context, ProductScreen(slug: s[1])); return; }
    if (ours && s.length == 2 && s.first == 'store') { go(context, StoreScreen(slug: s[1])); return; }
    if (ours && s.length == 1 && s.first == 'search') { go(context, BrowseScreen(query: u.queryParameters['q'] ?? '', category: u.queryParameters['category'], onSale: u.queryParameters['sale'] == '1', newest: u.queryParameters['sort'] == 'newest')); return; }
    openLink(context, u.hasScheme ? link : '$buildApiUrl$link');
  }

  Widget _quick() {
    final official = home?['officialStore'] as Map?;
    Widget one(String art, String t, VoidCallback f) => Expanded(
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: f,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 2),
              child: Column(children: [
                Container(padding: const EdgeInsets.all(8), decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18)), child: Image.asset('assets/art/$art.webp', width: 40, height: 40, excludeFromSemantics: true)),
                const SizedBox(height: 5),
                Text(t, maxLines: 2, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: TextStyle(fontSize: 12, height: ur ? 1.7 : 1.2, fontWeight: FontWeight.w600)),
              ]),
            ),
          ),
        );
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 6, 12, 0),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        one('deal', ur ? 'رعایت' : 'Deals', () => go(context, const BrowseScreen(onSale: true))),
        if (official != null) one('star', ur ? 'آفیشل اسٹور' : 'Official Store', () => go(context, StoreScreen(slug: '${official['slug'] ?? 'official'}'))),
        one('new', ur ? 'نیا سامان' : 'New items', () => go(context, const BrowseScreen(newest: true))),
        one('parcel', ur ? 'آرڈر ٹریک' : 'Track order', () => go(context, const TrackScreen())),
      ]),
    );
  }

  /// All categories as blocks: a tall one with two beside it, then a pair, and again.
  Widget _cats() {
    final h = 66 + MediaQuery.textScalerOf(context).scale(ur ? 38 : 34);
    Widget at(int i, {bool big = false}) => i < cats.length ? CategoryTile(cats[i] as Map<String, dynamic>, i, big: big) : const SizedBox.shrink();
    Widget pair(int i) => SizedBox(height: h, child: Row(children: [Expanded(child: at(i)), const SizedBox(width: 9), Expanded(child: at(i + 1))]));
    Widget tall(int i) => SizedBox(height: 2 * h + 9, child: Row(children: [Expanded(child: at(i, big: true)), const SizedBox(width: 9), Expanded(child: Column(children: [Expanded(child: SizedBox(width: double.infinity, child: at(i + 1))), const SizedBox(height: 9), Expanded(child: SizedBox(width: double.infinity, child: at(i + 2)))]))]));
    // any number of categories fills the width: one left over gets the whole row
    final rows = <Widget>[];
    for (var i = 0; i < cats.length;) {
      final left = cats.length - i, step = left == 1 ? 1 : i % 5 == 0 && left > 2 ? 3 : 2;
      if (i > 0) rows.add(const SizedBox(height: 9));
      rows.add(step == 1 ? SizedBox(height: h, width: double.infinity, child: at(i)) : step == 3 ? tall(i) : pair(i));
      i += step;
    }
    return Padding(padding: const EdgeInsets.symmetric(horizontal: 14), child: Column(children: rows));
  }

  Widget _shops() {
    final list = (home?['localStores'] as List?) ?? [];
    return SizedBox(
      height: ur ? 178 : 154,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        itemCount: list.length,
        separatorBuilder: (_, __) => const SizedBox(width: 10),
        itemBuilder: (_, i) {
          final s = list[i] as Map<String, dynamic>;
          final c = shopColors[i % shopColors.length];
          return SizedBox(
            width: 150,
            child: Material(
              color: zbGrey,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26)),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () => go(context, StoreScreen(slug: s['slug'] as String)),
                child: Column(children: [
                  SizedBox(height: 88, child: Stack(alignment: Alignment.topCenter, children: [
                    Container(height: 58, color: c),
                    Positioned(bottom: 0, child: Container(padding: const EdgeInsets.all(4), decoration: const BoxDecoration(color: zbGrey, shape: BoxShape.circle), child: ShopLogo('${s['name']}', logoKey: s['logo_key'] as String?, size: 52))),
                  ])),
                  const SizedBox(height: 6),
                  Padding(padding: const EdgeInsets.symmetric(horizontal: 8), child: Text(pickText(context, s['name'], s['name_ur']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700))),
                  Text(s['is_verified'] == true && Flags.instance.surelyOn('verified_badge') ? (ur ? 'اصلی دکان' : 'Checked shop') : (ur ? 'مقامی دکان' : 'Local shop'), style: const TextStyle(fontSize: 12, color: zbSoft)),
                ]),
              ),
            ),
          );
        },
      ),
    );
  }

  /// The owner's own store: its colour, banner, one line of news, and his items.
  Widget _official(Map<dynamic, dynamic> o) {
    final items = (o['items'] as List?) ?? const [], back = shopColor(o['color'] ?? (o['colors'] as Map?)?['primary']), ink = back.computeLuminance() > .35 ? zbNavy : Colors.white, banner = o['bannerKey'] as String?;
    final line = '${o['notice'] ?? ''}'.isNotEmpty ? '${o['notice']}' : pickText(context, o['description'], o['descriptionUr']);
    return Container(
      margin: const EdgeInsets.fromLTRB(14, 18, 14, 0),
      padding: const EdgeInsets.symmetric(vertical: 14),
      decoration: BoxDecoration(color: back, borderRadius: BorderRadius.circular(30)),
      clipBehavior: Clip.antiAlias,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        InkWell(
          onTap: () => go(context, StoreScreen(slug: '${o['slug'] ?? 'official'}')),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (banner != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: ClipRRect(borderRadius: BorderRadius.circular(20), child: SizedBox(height: 120, child: ProductImage(banner)))),
              Row(children: [
                ShopLogo('${o['name']}', logoKey: o['logoKey'] as String?, size: 52),
                const SizedBox(width: 12),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(pickText(context, o['name'], o['nameUr']), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: ink, fontSize: 19, fontWeight: FontWeight.w800)),
                  if (line.isNotEmpty) Text(line, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: ink)),
                ])),
                Icon(Icons.chevron_right, color: ink),
              ]),
            ]),
          ),
        ),
        if (items.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 14), child: _rail(items)),
      ]),
    );
  }

  Widget _rail(List<dynamic> items) => SizedBox(
        height: 144 + tileWords(context),
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          itemCount: items.length,
          separatorBuilder: (_, __) => const SizedBox(width: 10),
          itemBuilder: (_, i) => SizedBox(width: 144, child: ProductTile(items[i] as Map<String, dynamic>)),
        ),
      );

  Future<void> _placeSheet() => showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        showDragHandle: true,
        builder: (c) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: ListenableBuilder(
              listenable: Place.instance,
              builder: (c, _) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(ur ? 'سامان کہاں چاہیے؟' : 'Where do you want it?', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                const SizedBox(height: 12),
                const FindMeButton(),
                const SizedBox(height: 14),
                if (Flags.instance.on('show_city_picker')) PickField(label: ur ? 'شہر' : 'City', hint: ur ? 'شہر چنیں' : 'Choose your city', value: Api.instance.city,
                    items: [for (final x in cities) (x['slug'] as String, '${ur ? x['name_ur'] : x['name_en']}')],
                    onChanged: (v) {
                      final x = cities.firstWhere((x) => x['slug'] == v);
                      Navigator.pop(c);
                      Api.instance.setCity(v!, x['id'] as String);
                    }),
                const SizedBox(height: 14),
                if (Place.instance.areas.isNotEmpty) PickField(label: ur ? 'علاقہ' : 'Area', hint: ur ? 'اپنا علاقہ چنیں' : 'Choose your area', value: Place.instance.areaId,
                    items: [for (final a in Place.instance.areas) (a['id'] as String, pickText(context, a['name_en'], a['name_ur']))],
                    onChanged: (v) { Place.instance.choose(v); Navigator.pop(c); }),
              ]),
            ),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final on = Flags.instance.on;
    final hasCity = Api.instance.city != null;
    final cityMap = home?['city'] as Map?;
    final cityName = cityMap == null ? '' : pickText(context, cityMap['name_en'], cityMap['name_ur']);
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 16,
        title: Row(children: [
          Container(padding: const EdgeInsets.all(3), decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)), child: Image.asset('assets/brand/zahi-bazaar-logo-256.png', width: 34, height: 34)),
          const SizedBox(width: 10),
          const Flexible(child: Text('Zahi Bazaar', overflow: TextOverflow.ellipsis)),
        ]),
        actions: [if (on('show_language_switch')) const LangPill(), const SizedBox(width: 10)],
        bottom: !hasCity ? null : PreferredSize(
          preferredSize: Size.fromHeight(on('show_search') ? 100 : 44),
          child: Column(children: [
            if (on('show_search')) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 8), child: SearchField(onSearch: (q) => go(context, BrowseScreen(query: q)))),
            InkWell(
              onTap: _placeSheet,
              child: Container(
                height: 44,
                color: zbOrange,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: ListenableBuilder(
                  listenable: Place.instance,
                  builder: (context, _) {
                    final a = Place.instance.area;
                    return Row(children: [
                      const Icon(Icons.location_on_outlined, size: 18, color: zbNavy),
                      const SizedBox(width: 6),
                      Expanded(child: Text(a == null ? '$cityName · ${ur ? 'اپنا علاقہ چنیں' : 'choose your area'}' : '$cityName · ${pickText(context, a['name_en'], a['name_ur'])}',
                          overflow: TextOverflow.ellipsis, style: const TextStyle(color: zbNavy, fontWeight: FontWeight.w600))),
                      const Icon(Icons.expand_more, color: zbNavy),
                    ]);
                  },
                ),
              ),
            ),
          ]),
        ),
      ),
      body: !hasCity ? _welcome() : home == null
          ? (loading ? const Center(child: CircularProgressIndicator())
              : EmptyBox(error ?? '', icon: Icons.wifi_off_rounded, action: ur ? 'دوبارہ کوشش کریں' : 'Try again', onAction: _load))
          : RefreshIndicator(
              onRefresh: _load,
              child: NotificationListener<ScrollUpdateNotification>(
                onNotification: (n) { if (n.metrics.axis == Axis.vertical && n.metrics.extentAfter < 700) _next(); return false; },
                child: CustomScrollView(slivers: [
                  const SliverToBoxAdapter(child: Padding(padding: EdgeInsets.fromLTRB(14, 10, 14, 0), child: UpdateCard())),
                SliverList.list(children: [
                  if (home!['comingSoon'] == true)
                    Padding(padding: const EdgeInsets.fromLTRB(16, 14, 16, 0), child: Note(ur ? '$cityName میں زاہی بازار جلد آ رہا ہے۔' : 'Zahi Bazaar is coming soon to $cityName.'))
                  else
                    _front(cityName),
                  if (on('show_shortcuts')) _quick(),
                  if (flash.isNotEmpty) ...[SectionHead(ur ? 'فلیش سیل' : 'Flash Sale', end: CountdownText(DateTime.parse('${home!['flashEndsAt']}').toLocal())), _rail(flash)],
                  if (!Demo.instance.on.value) const ComingSales(),
                  if (cats.isNotEmpty && on('show_category_menu')) ...[
                    SectionHead(ur ? 'کیٹیگریز' : 'Categories', onAll: () => RootScreen.tab.value = RootScreen.categories),
                    _cats(),
                  ],
                  if (home!['officialStore'] is Map) _official(home!['officialStore'] as Map),
                  if (((home!['localStores'] as List?) ?? []).isNotEmpty) ...[SectionHead(ur ? 'آپ کے شہر کی دکانیں' : 'Shops in your city'), _shops()],
                  if (sale.isNotEmpty && flash.isEmpty) ...[SectionHead(ur ? 'رعایت والی چیزیں' : 'On sale', onAll: () => go(context, const BrowseScreen(onSale: true))), _rail(sale)],
                  if (popular.isNotEmpty && on('show_feed')) SectionHead(ur ? 'آپ کے لیے' : 'Just for you'),
                ]),
                if (on('show_feed')) SliverPadding(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
                  sliver: SliverGrid.builder(gridDelegate: productGrid(context), itemCount: popular.length, itemBuilder: (_, i) => ProductTile(popular[i] as Map<String, dynamic>)),
                ),
                if (popular.isEmpty) SliverToBoxAdapter(child: EmptyBox(ur ? 'ابھی یہاں کوئی سامان نہیں۔' : 'No items here yet.', icon: Icons.storefront_outlined)),
                const SliverToBoxAdapter(child: Padding(padding: EdgeInsets.only(bottom: 20), child: Text('A Product of Zahi Tech', textAlign: TextAlign.center, style: TextStyle(color: zbSoft, fontSize: 13)))),
              ])),
            ),
    );
  }
}
