import 'package:flutter/material.dart';
import '../api.dart';
import '../cart.dart';
import '../flags.dart';
import '../labels.dart';
import '../main.dart';
import '../place.dart';
import '../root.dart';
import '../widgets.dart';
import 'more.dart';
import 'store.dart';

class ProductScreen extends StatefulWidget {
  const ProductScreen({super.key, required this.slug});
  final String slug;
  @override
  State<ProductScreen> createState() => _ProductScreenState();
}

class _ProductScreenState extends State<ProductScreen> {
  Map<String, dynamic>? data;
  Object? error;
  String? method;
  int qty = 1, variant = 0, pic = 0;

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
    return Scaffold(
      appBar: AppBar(title: Text(title, overflow: TextOverflow.ellipsis), actions: [
        SaveButton(productId: '${p['id']}'),
        ListenableBuilder(listenable: Cart.instance, builder: (_, __) => IconButton(tooltip: ur ? 'کارٹ' : 'Cart',
            icon: Badge(isLabelVisible: Cart.instance.count > 0, label: Text('${Cart.instance.count}'), child: const Icon(Icons.shopping_cart_outlined)),
            onPressed: () => RootScreen.open(context, RootScreen.cart))),
      ]),
      bottomNavigationBar: !Flags.instance.on('show_cart_button') ? null : BottomAction(
        child: Row(children: [
          QtyStepper(qty: qty, max: stock.clamp(1, 100), onChanged: (n) => setState(() => qty = n)),
          const SizedBox(width: 12),
          Expanded(
            child: FilledButton(
              onPressed: !canAdd ? null : () async {
                final m = ScaffoldMessenger.of(context);
                await Cart.instance.add(CartLine(variantId: v['id'] as String, qty: qty, method: chosen ?? 'seller_delivery', title: '${p['title_en']}', titleUr: p['title_ur'] as String?,
                    slug: p['slug'] as String?, image: media.firstOrNull?['storage_key'] as String?, storeSlug: p['store_slug'] as String?, option: option(v), unitPrice: price, storeName: '${p['store_name']}'));
                m..hideCurrentSnackBar()..showSnackBar(SnackBar(
                  behavior: SnackBarBehavior.floating,
                  persist: false, // with a button it would otherwise stay for ever and cover the order button
                  duration: const Duration(seconds: 3),
                  content: Text(ur ? 'کارٹ میں شامل ہو گیا' : 'Added to cart'),
                  action: SnackBarAction(label: ur ? 'کارٹ دیکھیں' : 'Go to cart', textColor: zbOrange, onPressed: () { if (context.mounted) RootScreen.open(context, RootScreen.cart); }),
                ));
              },
              child: FittedBox(child: Text(stock > 0 ? '${ur ? 'کارٹ میں ڈالیں' : 'Add to cart'} · ${rs(price * qty)}' : (ur ? 'اسٹاک ختم' : 'Out of stock'))),
            ),
          ),
        ]),
      ),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        AspectRatio(
          aspectRatio: 1,
          child: Panel(
            margin: EdgeInsets.zero,
            padding: EdgeInsets.zero,
            child: media.isEmpty ? const ProductImage(null) : PageView.builder(
              itemCount: media.length,
              onPageChanged: (i) => setState(() => pic = i),
              itemBuilder: (_, i) => ProductImage(media[i]['storage_key'] as String?, fit: BoxFit.contain),
            ),
          ),
        ),
        if (media.length > 1) Padding(padding: const EdgeInsets.only(top: 8), child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          for (var i = 0; i < media.length; i++) Container(margin: const EdgeInsets.all(3), width: 8, height: 8, decoration: BoxDecoration(shape: BoxShape.circle, color: i == pic ? zbBlue : const Color(0xFFC3CDDD))),
        ])),
        const SizedBox(height: 14),
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text(rs(price), style: const TextStyle(fontSize: 27, fontWeight: FontWeight.w800)),
          if (v?['sale_price'] != null) Padding(padding: const EdgeInsetsDirectional.only(start: 8, bottom: 4), child: Text(rs(v!['price'] as num), style: const TextStyle(color: zbSoft, decoration: TextDecoration.lineThrough))),
        ]),
        Text(title, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w600)),
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton.icon(
              style: TextButton.styleFrom(padding: EdgeInsets.zero),
              onPressed: () => go(context, StoreScreen(slug: p['store_slug'] as String)),
              icon: const Icon(Icons.storefront_outlined, size: 20),
              label: Text('${p['store_name']}', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700))),
        ),
        if (closed) Note('${p['store_name']} ${ur ? 'ابھی بند ہے' : 'is closed right now'}${(p['storeOpen'] as Map)['opensText'] != null ? ' · ${(p['storeOpen'] as Map)['opensText']}' : ''}', bad: true),
        if (variants.length > 1) Padding(padding: const EdgeInsets.only(bottom: 12), child: Wrap(spacing: 8, children: [
          for (var i = 0; i < variants.length; i++)
            ChoiceChip(showCheckmark: false, label: Text(option(variants[i]).isEmpty ? '${variants[i]['sku']}' : option(variants[i])), selected: i == variant, onSelected: (_) => setState(() { variant = i; qty = 1; })),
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
        if (about.isNotEmpty) Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(ur ? 'تفصیل' : 'About this item', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)), const SizedBox(height: 6), Text(about)])),
        Text((data!['returnPolicy'] as Map?)?['returnable'] == true
            ? (ur ? 'ڈیلیوری کے ${data!['returnPolicy']['windowDays']} دن کے اندر واپسی ہو سکتی ہے۔' : 'Can be returned within ${data!['returnPolicy']['windowDays']} days of delivery.')
            : (ur ? 'یہ چیز واپس نہیں ہوتی۔' : 'This item cannot be returned.'), style: const TextStyle(color: zbSoft)),
      ]),
    );
  }
}
