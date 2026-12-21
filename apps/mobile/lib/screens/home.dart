import 'package:flutter/material.dart';
import '../api.dart';
import '../demo.dart';
import '../flags.dart';
import '../main.dart';
import 'account.dart';
import 'cart_screen.dart';
import 'product.dart';
import 'shop_server.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<dynamic> cities = [];
  List<dynamic> items = [];
  List<dynamic> cats = [];
  String? category;
  Map<String, dynamic>? home;
  String q = '';
  String? error;
  bool loading = false;

  bool get ur => Localizations.localeOf(context).languageCode == 'ur';

  @override
  void initState() {
    super.initState();
    Demo.instance.on.addListener(_load);
    Api.instance.shopServer.addListener(_load);
    Flags.instance.values.addListener(_rebuild);
    _load();
  }

  void _rebuild() { if (mounted) setState(() {}); }

  @override
  void dispose() {
    Demo.instance.on.removeListener(_load);
    Api.instance.shopServer.removeListener(_load);
    Flags.instance.values.removeListener(_rebuild);
    super.dispose();
  }

  Future<void> _startDemo() async {
    await Api.instance.setDemo(true);
    if (Api.instance.city == null) {
      final cities = (await Api.instance.call('GET', '/cities'))['cities'] as List;
      final kpt = cities.firstWhere((c) => c['launch_state'] != 'coming_soon', orElse: () => cities.first);
      await Api.instance.setCity(kpt['slug'] as String, kpt['id'] as String);
    }
    q = '';
    await _load();
  }

  Widget _demoCard() => Card(
        color: const Color(0xFFFFF4EA),
        margin: const EdgeInsets.only(top: 12),
        child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(ur ? 'ڈیمو دیکھیں (انٹرنیٹ کے بغیر)' : 'Try the demo (no internet needed)', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 4),
          Text(ur
              ? '4 آزمائشی دکانیں، 20 پروڈکٹس اور آزمائشی آرڈرز۔ کارٹ، چیک آؤٹ اور آرڈرز سب چلا کر دیکھیں۔'
              : '4 test shops, 20 products and test orders. Try the cart, checkout and orders.'),
          const SizedBox(height: 8),
          FilledButton.icon(onPressed: _startDemo, icon: const Icon(Icons.play_arrow_rounded), label: Text(ur ? 'ڈیمو شروع کریں' : 'Start demo')),
        ])),
      );

  Widget _shopCard() => Card(
        color: const Color(0xFFEEF3FC),
        margin: const EdgeInsets.only(top: 12),
        child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(ur ? 'اپنے کمپیوٹر کے سرور سے جڑیں (وائی فائی)' : 'Connect to your shop server (WiFi)', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 4),
          Text(ur ? 'اصل دکانیں، پروڈکٹس اور آرڈرز، آپ کے کمپیوٹر پر۔' : 'Real shops, products and orders, running on your own computer.'),
          const SizedBox(height: 8),
          OutlinedButton.icon(onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ShopServerScreen())),
              icon: const Icon(Icons.wifi_rounded), label: Text(ur ? 'پتہ لکھیں' : 'Enter address')),
        ])),
      );

  /// Welcome banner at the top of the shop.
  Widget _banner() {
    final cityName = (home?['city'] as Map?)?[ur ? 'name_ur' : 'name_en'];
    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(16),
          gradient: const LinearGradient(colors: [zbNavy, zbBlue], begin: Alignment.topLeft, end: Alignment.bottomRight)),
      child: Row(children: [
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(ur ? '${cityName ?? ''} کی دکانیں، اب فون پر' : '${cityName ?? 'Your city'}: shops on your phone',
              style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text(ur ? '${cityName ?? ''} کی دکانوں سے، گھر تک ڈیلیوری' : 'From shops in ${cityName ?? 'your city'}, delivered home',
              style: const TextStyle(color: Colors.white70)),
          const SizedBox(height: 8),
          Container(padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(color: zbOrange, borderRadius: BorderRadius.circular(20)),
              child: Text(ur ? 'کیش آن ڈیلیوری' : 'Cash on delivery', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 12))),
        ])),
        const Icon(Icons.storefront_rounded, color: Colors.white, size: 56),
      ]),
    );
  }

  /// Round category icons in one row that scrolls sideways; a tap shows only that category (tap again for all).
  Widget _cats() => Container(
        margin: const EdgeInsets.only(top: 12),
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14)),
        child: SizedBox(
          height: 82,
          child: ListView(scrollDirection: Axis.horizontal, children: [
            for (final c in cats)
              InkWell(
                onTap: () {
                  setState(() => category = category == c['slug'] ? null : c['slug'] as String);
                  _load();
                },
                child: SizedBox(
                  width: 78,
                  child: Column(children: [
                    Container(
                      width: 52,
                      height: 52,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: category == c['slug'] ? const Color(0xFFFFE9D6) : const Color(0xFFEEF3FF),
                        border: category == c['slug'] ? Border.all(color: zbOrange, width: 2) : null,
                      ),
                      child: Text(catIcon[c['slug']] ?? '🏷️', style: const TextStyle(fontSize: 24)),
                    ),
                    const SizedBox(height: 4),
                    Text('${ur && c['name_ur'] != null ? c['name_ur'] : c['name_en']}',
                        maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600)),
                  ]),
                ),
              ),
          ]),
        ),
      );

  Future<void> _load() async {
    setState(() { loading = true; error = null; });
    Flags.instance.refresh();
    try {
      cities = ((await Api.instance.call('GET', '/cities'))['cities'] as List);
      if (Api.instance.city != null) {
        home = await Api.instance.call('GET', '/home') as Map<String, dynamic>;
        try {
          cats = ((await Api.instance.call('GET', '/categories'))['categories'] as List).where((c) => c['parent_id'] == null).toList();
        } catch (_) {}
        final cat = category == null ? '' : '&category=${Uri.encodeQueryComponent(category!)}';
        items = ((await Api.instance.call('GET', '/search?q=${Uri.encodeQueryComponent(q)}$cat'))['items'] as List);
      }
    } catch (e) {
      error = friendlyError(e, ur: ur);
    }
    if (mounted) setState(() => loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final on = Flags.instance.on;
    return Scaffold(
      appBar: AppBar(
        title: Row(children: [
          ClipRRect(borderRadius: BorderRadius.circular(6), child: Image.asset('assets/brand/zahi-bazaar-logo-256.png', width: 34, height: 34)),
          const SizedBox(width: 8),
          const Text('ZAHI BAZAAR', style: TextStyle(fontWeight: FontWeight.w800)),
        ]),
        actions: [
          if (on('show_language_switch')) const LangPill(),
          if (on('show_cart_button')) IconButton(icon: const Icon(Icons.shopping_cart_outlined), onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const CartScreen()))),
          IconButton(icon: const Icon(Icons.person_outline), onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AccountScreen()))),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          if (on('show_city_picker') || Api.instance.city == null) DropdownButtonFormField<String>(
            initialValue: Api.instance.city,
            decoration: InputDecoration(labelText: ur ? 'اپنا شہر منتخب کریں' : 'Choose your city', filled: true, fillColor: Colors.white),
            items: [for (final c in cities) DropdownMenuItem(value: c['slug'] as String,
                child: Text('${ur ? c['name_ur'] : c['name_en']}${c['launch_state'] == 'coming_soon' ? (ur ? ' · جلد آ رہا ہے' : ' · Coming soon') : ''}'))],
            onChanged: (v) async {
              final c = cities.firstWhere((x) => x['slug'] == v);
              await Api.instance.setCity(v!, c['id'] as String);
              _load();
            },
          ),
          const SizedBox(height: 10),
          if (on('show_search')) TextField(
            decoration: InputDecoration(hintText: ur ? 'مصنوعات تلاش کریں…' : 'Search products…', prefixIcon: const Icon(Icons.search), filled: true, fillColor: Colors.white),
            onSubmitted: (v) { q = v; _load(); },
          ),
          if (error != null) Card(margin: const EdgeInsets.only(top: 12), child: Padding(padding: const EdgeInsets.all(16), child: Column(children: [
            const Icon(Icons.wifi_off_rounded, color: zbBlue, size: 36),
            const SizedBox(height: 8),
            Text(error!, textAlign: TextAlign.center, style: const TextStyle(fontSize: 15)),
            const SizedBox(height: 8),
            FilledButton.icon(onPressed: _load, icon: const Icon(Icons.refresh), label: Text(ur ? 'دوبارہ کوشش کریں' : 'Try again')),
          ]))),
          if (!Demo.instance.on.value && (error != null || Api.instance.city == null)) _demoCard(),
          if (!Demo.instance.on.value && Api.instance.shopServer.value == null && (error != null || Api.instance.city == null)) _shopCard(),
          if (cats.isNotEmpty && on('show_category_menu')) _cats(),
          if (items.isNotEmpty && home?['comingSoon'] != true && on('show_topbar_message')) _banner(),
          if (home?['comingSoon'] == true)
            Card(color: zbBlue, child: Padding(padding: const EdgeInsets.all(16),
                child: Text(ur ? 'آپ کے شہر میں زاہی بازار جلد آ رہا ہے۔' : 'Zahi Bazaar is coming soon to your city.', style: const TextStyle(color: Colors.white, fontSize: 16)))),
          if (home?['officialStore'] != null)
            Card(child: ListTile(title: Text('${home!['officialStore']['name']}'), subtitle: Text('${home!['officialStore']['description'] ?? ''}'),
                trailing: (home!['officialStore']['badge']?['visible'] == true) ? Chip(label: Text('${home!['officialStore']['badge']['labelEn']}')) : null)),
          if (loading) const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator())),
          GridView.count(
            crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), childAspectRatio: .68, mainAxisSpacing: 8, crossAxisSpacing: 8,
            children: [for (final p in items) _ProductTile(p as Map<String, dynamic>)],
          ),
          if (!loading && items.isEmpty && Api.instance.city != null) Padding(padding: const EdgeInsets.all(24), child: Center(child: Text(ur ? 'ابھی یہاں کچھ نہیں' : 'Nothing here yet'))),
          const SizedBox(height: 24),
          const Center(child: Text('A Product of Zahi Tech', style: TextStyle(color: Colors.black54))),
        ]),
      ),
    );
  }
}

class _ProductTile extends StatelessWidget {
  const _ProductTile(this.p);
  final Map<String, dynamic> p;
  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ProductScreen(slug: p['slug'] as String))),
      child: Card(clipBehavior: Clip.antiAlias, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        AspectRatio(aspectRatio: 1, child: ProductImage(p['image_key'] as String?)),
        Padding(padding: const EdgeInsets.all(8), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${isUrdu(context) && p['title_ur'] != null ? p['title_ur'] : p['title_en']}', maxLines: 2, overflow: TextOverflow.ellipsis),
          Text(rs(p['price'] as num?), style: const TextStyle(color: zbOrange, fontWeight: FontWeight.bold)),
          Text('${p['store_name']}', style: const TextStyle(fontSize: 12, color: Colors.black54)),
        ])),
      ])),
    );
  }
}
