import 'package:flutter/material.dart';
import '../api.dart';
import '../cart.dart';
import '../flags.dart';
import '../labels.dart';
import '../main.dart';
import '../place.dart';
import '../root.dart';
import '../widgets.dart';
import 'chat.dart';
import 'more.dart';
import 'offers.dart';
import 'store.dart';

class ProductScreen extends StatefulWidget {
  const ProductScreen({super.key, required this.slug, this.qty = 1});
  final String slug;
  final int qty; // from an agreed price for many pieces
  @override
  State<ProductScreen> createState() => _ProductScreenState();
}

class _ProductScreenState extends State<ProductScreen> {
  Map<String, dynamic>? data;
  Object? error;
  String? method;
  int variant = 0, pic = 0;
  late int qty = widget.qty;
  Map<String, dynamic>? mine; // what is this person's own here: coupons, reminder

  @override
  void initState() {
    super.initState();
    Place.instance.addListener(_load);
    Place.instance.refresh();
    _load();
  }

  @override
  void dispose() {
    Place.instance.removeListener(_load);
    super.dispose();
  }

  Future<void> _load() async {
    final area = Place.instance.areaId;
    try {
      final d = await Api.instance.call('GET', '/products/${widget.slug}${area == null ? '' : '?area=$area'}');
      if (mounted) setState(() { data = d as Map<String, dynamic>; error = null; });
      if (mine == null && await Api.instance.loggedIn) {
        try {
          final m = await Api.instance.call('GET', '/offers/state?product=${d['product']['id']}');
          if (mounted) setState(() => mine = m as Map<String, dynamic>);
        } catch (_) {}
      }
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    if (data == null) {
      return Scaffold(appBar: AppBar(), body: error == null ? const Center(child: CircularProgressIndicator())
          : EmptyBox(friendlyError(error!, ur: ur), icon: Icons.wifi_off_rounded, action: ur ? 'دوبارہ کوشش کریں' : 'Try again', onAction: () { setState(() => error = null); _load(); }));
    }
    final p = data!['product'] as Map<String, dynamic>;
    final variants = (data!['variants'] as List).cast<Map<String, dynamic>>();
    final v = variants.isEmpty ? null : variants[variant.clamp(0, variants.length - 1)];
    final opts = ((data!['deliveryOptions'] as List?) ?? []).cast<Map<String, dynamic>>();
    final media = (data!['media'] as List).cast<Map<String, dynamic>>();
    final price = v == null ? 0 : ((v['sale_price'] ?? v['price']) as num).toInt();
    final chosen = opts.any((o) => o['method'] == method) ? method : opts.firstOrNull?['method'] as String?;
    final closed = p['storeOpen'] is Map && (p['storeOpen'] as Map)['open'] == false;
    final stock = ((v?['available'] as num?) ?? 0).toInt();
    final areas = Place.instance.areas, area = Place.instance.areaId;
    final home = opts.any((o) => o['method'] != 'pickup');
    final title = pickText(context, p['title_en'], p['title_ur']);
    final about = pickText(context, p['description_en'], p['description_ur']);
    String option(Map<String, dynamic> x) => ((x['options'] as Map?) ?? {}).values.join(' / ');
    final canAdd = v != null && stock > 0 && !closed && (chosen != null || (area == null && areas.isNotEmpty));
    CartLine line() => CartLine(variantId: v!['id'] as String, qty: qty.clamp(1, stock < 1 ? 1 : stock), method: chosen ?? 'seller_delivery', title: '${p['title_en']}', titleUr: p['title_ur'] as String?,
        slug: p['slug'] as String?, image: media.firstOrNull?['storage_key'] as String?, storeSlug: p['store_slug'] as String?, option: option(v), unitPrice: price, storeName: '${p['store_name']}');
    final list = ((v?['price'] as num?) ?? 0).toInt(), rated = (p['rating_count'] as num?) ?? 0, sold = (p['sold_count'] as num?) ?? 0;
    return Scaffold(
      appBar: AppBar(title: Text(title, overflow: TextOverflow.ellipsis), actions: [
        SaveButton(productId: '${p['id']}'),
        ListenableBuilder(listenable: Cart.instance, builder: (_, __) => IconButton(tooltip: ur ? 'کارٹ' : 'Cart',
            icon: Badge(isLabelVisible: Cart.instance.count > 0, label: Text('${Cart.instance.count}'), child: const Icon(Icons.shopping_cart_outlined)),
            onPressed: () => RootScreen.open(context, RootScreen.cart))),
      ]),
      bottomNavigationBar: !Flags.instance.on('show_cart_button') ? null : BottomAction(
        child: Row(children: [
          IconButton(tooltip: ur ? 'دکان' : 'Shop', color: zbNavy, icon: const Icon(Icons.storefront_outlined, size: 26), onPressed: () => go(context, StoreScreen(slug: p['store_slug'] as String))),
          const SizedBox(width: 6),
          Expanded(
            child: FilledButton(
              style: FilledButton.styleFrom(backgroundColor: zbGrey, foregroundColor: zbNavy, padding: const EdgeInsets.symmetric(horizontal: 8)),
              onPressed: !canAdd ? null : () async {
                await Cart.instance.add(line());
                if (context.mounted) RootScreen.open(context, RootScreen.cart);
              },
              child: FittedBox(child: Text(ur ? 'ابھی خریدیں' : 'Buy now')),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: FilledButton(
              style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 8)),
              onPressed: !canAdd ? null : () async {
                final m = ScaffoldMessenger.of(context);
                await Cart.instance.add(line());
                m..hideCurrentSnackBar()..showSnackBar(SnackBar(
                  behavior: SnackBarBehavior.floating,
                  persist: false, // with a button it would otherwise stay for ever and cover the order button
                  duration: const Duration(seconds: 3),
                  content: Text(ur ? 'کارٹ میں شامل ہو گیا' : 'Added to cart'),
                  action: SnackBarAction(label: ur ? 'کارٹ دیکھیں' : 'Go to cart', textColor: zbOrange, onPressed: () { if (context.mounted) RootScreen.open(context, RootScreen.cart); }),
                ));
              },
              child: FittedBox(child: Text(stock > 0 ? (ur ? 'کارٹ میں ڈالیں' : 'Add to cart') : (ur ? 'اسٹاک ختم' : 'Out of stock'))),
            ),
          ),
        ]),
      ),
      body: ListView(children: [
        // the picture fills the width of a phone and stays reasonable on a tablet
        SizedBox(
          height: MediaQuery.sizeOf(context).width.clamp(200, 480).toDouble(),
          child: Stack(children: [
            Positioned.fill(child: ColoredBox(color: Colors.white, child: media.isEmpty ? const ProductImage(null) : PageView.builder(
              itemCount: media.length,
              onPageChanged: (i) => setState(() => pic = i),
              itemBuilder: (_, i) => ProductImage(media[i]['storage_key'] as String?, fit: BoxFit.contain),
            ))),
            if (media.length > 1) PositionedDirectional(end: 12, bottom: 12, child: Container(padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3), decoration: BoxDecoration(color: const Color(0xC710254C), borderRadius: BorderRadius.circular(20)),
                child: Text('${pic + 1}/${media.length}', textDirection: TextDirection.ltr, style: const TextStyle(color: Colors.white, fontSize: 13)))),
          ]),
        ),
        Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Flexible(child: Text(rs(price), style: const TextStyle(fontSize: 32, height: 1.2, fontWeight: FontWeight.w800, color: zbInk))),
          if (list > price) ...[
            Padding(padding: const EdgeInsetsDirectional.only(start: 8, bottom: 4), child: Text(rs(list), style: const TextStyle(color: zbSoft, decoration: TextDecoration.lineThrough))),
            Padding(padding: const EdgeInsetsDirectional.only(start: 8, bottom: 4), child: Badge2('-${((1 - price / list) * 100).round()}%', zbRed)),
          ],
        ]),
        Text(title, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w600)),
        Padding(padding: const EdgeInsets.only(top: 4, bottom: 10), child: Row(children: [
          if (rated > 0) ...[const Icon(Icons.star_rounded, size: 18, color: zbOrangeDeep), Text(' ${(num.tryParse('${p['rating_avg']}') ?? 0).toStringAsFixed(1)} ($rated)', style: const TextStyle(color: zbSoft))]
          else Text(ur ? 'ابھی کوئی رائے نہیں' : 'No reviews yet', style: const TextStyle(color: zbSoft)),
          if (sold > 0) Flexible(child: Text(ur ? '  ·  $sold فروخت' : '  ·  $sold sold', overflow: TextOverflow.ellipsis, style: const TextStyle(color: zbSoft))),
        ])),
        Marks(data!['about'] as Map?, promise: (data!['returnPolicy'] as Map?)?['promise'] == true, days: (data!['returnPolicy'] as Map?)?['windowDays']),
        for (final c in ((data!['coupons'] as List?) ?? []).cast<Map<String, dynamic>>()) CouponTicket(c, key: ValueKey(c['id']), collected: ((mine?['coupons'] as List?) ?? []).contains(c['id'])),
        if (p['store_verified'] == true && Flags.instance.surelyOn('verified_badge')) const Padding(padding: EdgeInsets.only(bottom: 6), child: CheckedShop()),
        Panel(padding: EdgeInsets.zero, child: ListTile(leading: ShopLogo('${p['store_name']}', size: 42), title: Text('${p['store_name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: Text('${p['origin_city_name'] ?? ''}'), trailing: const Icon(Icons.chevron_right), onTap: () => go(context, StoreScreen(slug: p['store_slug'] as String)))),
        if (Flags.instance.surelyOn('chat')) Padding(padding: const EdgeInsets.only(bottom: 12), child: SizedBox(width: double.infinity, child: OutlinedButton.icon(
            onPressed: () => askShop(context, '${p['store_slug']}', productSlug: '${p['slug']}', about: title), icon: const Icon(Icons.chat_bubble_outline, size: 20), label: Text(ur ? 'دکان سے پوچھیں' : 'Ask the shop')))),
        if (data!['comingSale'] is Map) Panel(child: Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${ur ? 'سیل شروع ہوگی' : 'Sale starts'} ${whenText(data!['comingSale']['starts_at'])}', style: const TextStyle(color: zbSoft)), Text(rs(data!['comingSale']['price'] as num?), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800))]),
          if (DateTime.tryParse('${data!['comingSale']['starts_at']}') != null) CountdownText(DateTime.parse('${data!['comingSale']['starts_at']}')),
          RemindButton(productId: '${p['id']}', on: mine?['reminded'] == true),
        ])),
        for (final d in ((data!['deals'] as List?) ?? []).cast<Map<String, dynamic>>()) DealBox(d, here: widget.slug),
        if (closed) Note('${p['store_name']} ${ur ? 'ابھی بند ہے' : 'is closed right now'}${(p['storeOpen'] as Map)['opensText'] != null ? ' · ${(p['storeOpen'] as Map)['opensText']}' : ''}', bad: true),
        if (variants.length > 1) Padding(padding: const EdgeInsets.only(bottom: 12), child: Wrap(spacing: 8, children: [
          for (var i = 0; i < variants.length; i++)
            ChoiceChip(showCheckmark: false, label: Text(option(variants[i]).isEmpty ? '${variants[i]['sku']}' : option(variants[i])), selected: i == variant, onSelected: (_) => setState(() { variant = i; qty = 1; })),
        ])),
        Padding(padding: const EdgeInsets.only(bottom: 12), child: Row(children: [
          Expanded(child: Text(ur ? 'تعداد' : 'Quantity', style: const TextStyle(fontWeight: FontWeight.w700))),
          QtyStepper(qty: qty, max: stock.clamp(1, 1000), onChanged: (n) => setState(() => qty = n)),
        ])),
        Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(ur ? 'سامان کیسے ملے گا؟' : 'How you get it', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
          if (areas.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: PickField(label: ur ? 'آپ کا علاقہ' : 'Your area', hint: ur ? 'علاقہ چنیں' : 'Choose your area', value: area,
              items: [for (final a in areas) (a['id'] as String, pickText(context, a['name_en'], a['name_ur']))], onChanged: Place.instance.choose)),
          if (!home && areas.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(
              area == null ? (ur ? 'گھر پر ڈیلیوری دیکھنے کے لیے اپنا علاقہ چنیں۔' : 'Choose your area to see home delivery and its charge.') : (ur ? 'یہ دکان ابھی اس علاقے میں گھر پر ڈیلیوری نہیں کرتی۔' : 'This shop does not deliver to this area yet.'),
              style: const TextStyle(color: zbSoft))),
          for (final o in opts) WayTile(
            selected: o['method'] == chosen,
            icon: o['method'] == 'pickup' ? Icons.storefront_outlined : Icons.local_shipping_outlined,
            title: methodText(o['method'] as String, ur),
            note: [etaText(o, ur), if (o['freeAbove'] != null) ur ? '${rs(o['freeAbove'] as num)} سے اوپر مفت' : 'free above ${rs(o['freeAbove'] as num)}'].where((x) => x.isNotEmpty).join(' · '),
            price: (o['charge'] as num) == 0 ? (ur ? 'مفت' : 'Free') : rs(o['charge'] as num),
            onTap: () => setState(() => method = o['method'] as String),
          ),
        ])),
        if (Flags.instance.surelyOn('bulk_requests')) Padding(padding: const EdgeInsets.only(bottom: 12), child: SizedBox(width: double.infinity, child: OutlinedButton.icon(onPressed: () => askForMany(context, '${p['id']}'), icon: const Icon(Icons.inventory_2_outlined, size: 20), label: Text(ur ? 'زیادہ چاہییں؟ ریٹ پوچھیں' : 'Need many? Ask for a price')))),
        SpecTable(data!['about'] as Map?),
        if (about.isNotEmpty) Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(ur ? 'تفصیل' : 'About this item', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)), const SizedBox(height: 6), Text(about)])),
        Text((data!['returnPolicy'] as Map?)?['returnable'] == true
            ? (ur ? 'ڈیلیوری کے ${data!['returnPolicy']['windowDays']} دن کے اندر واپسی ہو سکتی ہے۔' : 'Can be returned within ${data!['returnPolicy']['windowDays']} days of delivery.')
            : (ur ? 'یہ چیز واپس نہیں ہوتی۔' : 'This item cannot be returned.'), style: const TextStyle(color: zbSoft)),
        ])),
        _Alike(slug: widget.slug),
      ]),
    );
  }
}

/// Items like this one, the nearest first. Nothing shows when there are none or the internet is gone.
class _Alike extends StatefulWidget {
  const _Alike({required this.slug});
  final String slug;
  @override
  State<_Alike> createState() => _AlikeState();
}

class _AlikeState extends State<_Alike> {
  late final Future<dynamic> load = Api.instance.call('GET', '/products/${widget.slug}/similar');
  @override
  Widget build(BuildContext context) => FutureBuilder<dynamic>(
        future: load,
        builder: (context, s) {
          final items = [for (final p in ((s.data as Map?)?['items'] as List?) ?? []) if (p['slug'] != widget.slug) p as Map<String, dynamic>];
          if (items.isEmpty) return const SizedBox.shrink();
          return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SectionHead(isUrdu(context) ? 'اس جیسی اور چیزیں' : 'More like this'),
            SizedBox(
              height: 144 + tileWords(context),
              child: ListView.separated(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), itemCount: items.length, separatorBuilder: (_, __) => const SizedBox(width: 10),
                  itemBuilder: (_, i) => SizedBox(width: 144, child: ProductTile(items[i]))),
            ),
            const SizedBox(height: 20),
          ]);
        },
      );
}
