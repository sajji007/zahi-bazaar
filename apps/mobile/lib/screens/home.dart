import 'package:flutter/material.dart';
import '../api.dart';
import '../demo.dart';
import '../flags.dart';
import '../main.dart';
import '../place.dart';
import '../root.dart';
import '../widgets.dart';
import 'browse.dart';
import 'shop_server.dart';
import 'store.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<dynamic> cities = [], cats = [], popular = [], sale = [];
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
          api.call('GET', '/home'), api.call('GET', '/categories'), api.call('GET', '/search?sort=popular&limit=40'), api.call('GET', '/search?onSale=1&limit=12')]);
        home = r[0] as Map<String, dynamic>;
        cats = (r[1]['categories'] as List).where((c) => c['parent_id'] == null).toList();
        popular = r[2]['items'] as List;
        sale = r[3]['items'] as List;
      }
    } catch (e) {
      if (mounted) error = friendlyError(e, ur: ur);
    }
    if (mounted) setState(() => loading = false);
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
              const Awning(height: 26),
              Padding(
                padding: const EdgeInsets.fromLTRB(18, 18, 18, 20),
                child: Column(children: [
                  Image.asset('assets/brand/zahi-bazaar-logo-256.png', width: 84, height: 84),
                  const SizedBox(height: 8),
                  Text(ur ? 'زاہی بازار میں خوش آمدید' : 'Welcome to Zahi Bazaar', textAlign: TextAlign.center, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Text(ur ? 'اپنا شہر چنیں تاکہ آپ کے قریب کی دکانیں نظر آئیں۔' : 'Choose your city to see the shops near you.', textAlign: TextAlign.center, style: const TextStyle(color: zbSoft)),
                  const SizedBox(height: 14),
                  if (loading) const Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator()),
                  for (final c in cities)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: SizedBox(
                          width: double.infinity,
                          child: OutlinedButton(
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

  Widget _front(String city) => Container(
        margin: const EdgeInsets.fromLTRB(16, 14, 16, 0),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: zbLine)),
        clipBehavior: Clip.antiAlias,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Awning(),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ur ? '$city کا بازار، آپ کے گھر تک' : "$city's bazaar, at your door", style: TextStyle(fontSize: ur ? 21 : 24, height: ur ? 1.7 : 1.2, fontWeight: FontWeight.w800)),
              const SizedBox(height: 4),
              Text(ur ? 'اپنے شہر کی دکانوں سے منگوائیں۔ پیسے سامان ملنے پر دیں۔' : 'Order from the shops you know. Pay when it reaches you.', style: const TextStyle(color: zbSoft, fontSize: 15)),
            ]),
          ),
        ]),
      );

  Widget _cats() => SizedBox(
        height: 186,
        child: GridView.builder(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 2, mainAxisSpacing: 10, crossAxisSpacing: 10, mainAxisExtent: 104),
          itemCount: cats.length,
          itemBuilder: (_, i) => CategoryTile(cats[i] as Map<String, dynamic>, i),
        ),
      );

  Widget _shops() {
    final list = (home?['localStores'] as List?) ?? [];
    return SizedBox(
      height: ur ? 158 : 146,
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
              color: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: zbLine)),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () => go(context, StoreScreen(slug: s['slug'] as String)),
                child: Column(children: [
                  Awning(color: c.$1, pale: c.$2, height: 20),
                  const SizedBox(height: 8),
                  ShopLogo('${s['name']}', logoKey: s['logo_key'] as String?, size: 48),
                  const SizedBox(height: 6),
                  Padding(padding: const EdgeInsets.symmetric(horizontal: 8), child: Text(pickText(context, s['name'], s['name_ur']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700))),
                  Text(s['is_verified'] == true ? (ur ? 'تصدیق شدہ' : 'Verified shop') : (ur ? 'مقامی دکان' : 'Local shop'), style: const TextStyle(fontSize: 12, color: zbSoft)),
                ]),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _rail(List<dynamic> items) => SizedBox(
        height: 160 + MediaQuery.textScalerOf(context).scale(ur ? 100 : 82),
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          itemCount: items.length,
          separatorBuilder: (_, __) => const SizedBox(width: 10),
          itemBuilder: (_, i) => SizedBox(width: 160, child: ProductTile(items[i] as Map<String, dynamic>)),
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
                const SizedBox(height: 16),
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
          ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.asset('assets/brand/zahi-bazaar-logo-256.png', width: 34, height: 34)),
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
                color: const Color(0xFF0B1B3A),
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: ListenableBuilder(
                  listenable: Place.instance,
                  builder: (context, _) {
                    final a = Place.instance.area;
                    return Row(children: [
                      const Icon(Icons.location_on_outlined, size: 18, color: Colors.white70),
                      const SizedBox(width: 6),
                      Expanded(child: Text(a == null ? '$cityName · ${ur ? 'اپنا علاقہ چنیں' : 'choose your area'}' : '$cityName · ${pickText(context, a['name_en'], a['name_ur'])}',
                          overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600))),
                      const Icon(Icons.expand_more, color: Colors.white70),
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
              child: CustomScrollView(slivers: [
                SliverList.list(children: [
                  if (home!['comingSoon'] == true)
                    Padding(padding: const EdgeInsets.fromLTRB(16, 14, 16, 0), child: Note(ur ? '$cityName میں زاہی بازار جلد آ رہا ہے۔' : 'Zahi Bazaar is coming soon to $cityName.'))
                  else
                    _front(cityName),
                  if (cats.isNotEmpty && on('show_category_menu')) ...[
                    SectionHead(ur ? 'کیٹیگریز' : 'Categories', onAll: () => RootScreen.tab.value = RootScreen.categories),
                    _cats(),
                  ],
                  if (((home!['localStores'] as List?) ?? []).isNotEmpty) ...[SectionHead(ur ? 'آپ کے شہر کی دکانیں' : 'Shops in your city'), _shops()],
                  if (sale.isNotEmpty) ...[SectionHead(ur ? 'رعایت والی چیزیں' : 'On sale'), _rail(sale)],
                  if (popular.isNotEmpty) SectionHead(ur ? 'سب چیزیں' : 'All items'),
                ]),
                SliverPadding(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
                  sliver: SliverGrid.builder(gridDelegate: productGrid(context), itemCount: popular.length, itemBuilder: (_, i) => ProductTile(popular[i] as Map<String, dynamic>)),
                ),
                if (popular.isEmpty) SliverToBoxAdapter(child: EmptyBox(ur ? 'ابھی یہاں کوئی سامان نہیں۔' : 'No items here yet.', icon: Icons.storefront_outlined)),
                const SliverToBoxAdapter(child: Padding(padding: EdgeInsets.only(bottom: 20), child: Text('A Product of Zahi Tech', textAlign: TextAlign.center, style: TextStyle(color: zbSoft, fontSize: 13)))),
              ]),
            ),
    );
  }
}
