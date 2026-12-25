import 'dart:async';
import 'package:flutter/material.dart';
import '../api.dart';
import '../cart.dart';
import '../flags.dart';
import '../labels.dart';
import '../main.dart';
import '../place.dart';
import '../root.dart';
import '../widgets.dart';
import 'auth.dart';
import 'orders.dart';
import 'product.dart';

class _Shop {
  _Shop(this.name, this.lines, this.options, this.method);
  final String name;
  final List<CartLine> lines;
  final List<Map<String, dynamic>> options;
  final String? method;
  num get sum => lines.fold<num>(0, (n, l) => n + l.unitPrice * l.qty);
}

/// The cart, shop by shop: each shop shows how it can get the goods to the customer. The total appears by itself
/// once the address is complete, and one big button stays at the bottom.
class CartScreen extends StatefulWidget {
  const CartScreen({super.key});
  @override
  State<CartScreen> createState() => _CartScreenState();
}

class _CartScreenState extends State<CartScreen> {
  final name = TextEditingController(), phone = TextEditingController(), line1 = TextEditingController(), landmark = TextEditingController();
  List<Map<String, dynamic>> addresses = [];
  String? addressId;
  Map<String, dynamic>? options; // variant id -> delivery choices
  final Map<String, String> want = {}; // what the customer pressed, per shop
  Map<String, dynamic>? quote;
  String? error;
  bool busy = false, quoting = false, authed = false, useCoins = false, noCoupon = false;
  Timer? _timer;
  int _ask = 0;
  String _optionsFor = '';
  String idemKey = newIdempotencyKey(); // one key per order: a double tap or a retry never makes two orders

  bool get ur => isUrdu(context);
  Map<String, dynamic>? get saved => authed ? addresses.where((a) => a['id'] == addressId).firstOrNull : null;
  String? get destCity => (saved?['city_id'] ?? Api.instance.cityId) as String?;
  String? get destArea => saved != null ? saved!['area_id'] as String? : Place.instance.areaId;
  /// An order always needs an account (the owner's rule).
  bool get mayOrder => authed;

  @override
  void initState() {
    super.initState();
    for (final c in [name, phone, line1, landmark]) {
      c.addListener(_later);
    }
    Cart.instance.addListener(_changed);
    Place.instance.addListener(_changed);
    Flags.instance.values.addListener(_changed);
    Api.instance.sessionChanged.addListener(_who);
    Place.instance.refresh();
    _who();
  }

  @override
  void dispose() {
    _timer?.cancel();
    Cart.instance.removeListener(_changed);
    Place.instance.removeListener(_changed);
    Flags.instance.values.removeListener(_changed);
    Api.instance.sessionChanged.removeListener(_who);
    for (final c in [name, phone, line1, landmark]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _who() async {
    authed = await Api.instance.loggedIn;
    addresses = [];
    addressId = null;
    if (authed) {
      try {
        addresses = ((await Api.instance.call('GET', '/me/addresses'))['addresses'] as List).cast<Map<String, dynamic>>();
        addressId = addresses.firstOrNull?['id'] as String?;
        final u = (await Api.instance.call('GET', '/auth/me'))['user'] as Map;
        if (name.text.isEmpty) name.text = '${u['full_name'] ?? ''}';
        if (phone.text.isEmpty) phone.text = '${u['phone'] ?? ''}'.replaceFirst('+92', '0');
      } catch (_) {}
    }
    _changed();
  }

  void _changed() {
    if (!mounted) return;
    setState(() {});
    _loadOptions();
    _later();
  }

  /// Asks what each shop can do for this address, again only when the items, city or area change.
  Future<void> _loadOptions() async {
    final ids = Cart.instance.lines.map((l) => l.variantId).toSet().toList()..sort();
    final city = destCity;
    if (ids.isEmpty || city == null) return;
    final key = '${ids.join(',')}|$city|$destArea|$apiUrl|${Flags.instance.on('store_pickup')}';
    if (key == _optionsFor) return;
    _optionsFor = key;
    try {
      final r = await Api.instance.call('POST', '/delivery-options?city=$city', body: {'variantIds': ids, 'areaId': destArea});
      if (!mounted || key != _optionsFor) return;
      setState(() => options = (r['options'] as Map).cast<String, dynamic>());
      _later();
    } catch (e) {
      _optionsFor = '';
      if (mounted) setState(() => error = friendlyError(e, ur: ur));
    }
  }

  List<_Shop> get shops {
    final names = <String>{for (final l in Cart.instance.lines) l.storeName};
    return [for (final n in names) _shop(n, Cart.instance.lines.where((l) => l.storeName == n).toList())];
  }

  _Shop _shop(String n, List<CartLine> own) {
    final lists = [for (final l in own) ((options?[l.variantId] as List?) ?? []).cast<Map<String, dynamic>>()];
    final common = lists.first.where((o) => lists.every((x) => x.any((y) => y['method'] == o['method']))).toList();
    final w = want[n] ?? own.first.method;
    final m = common.any((o) => o['method'] == w) ? w : common.firstOrNull?['method'] as String?;
    return _Shop(n, own, common, m);
  }

  Map<String, dynamic> _body(List<_Shop> s) => {
        'items': [for (final x in s) for (final l in x.lines) {'variantId': l.variantId, 'qty': l.qty, 'method': x.method}],
        'paymentMethod': s.every((x) => x.method == 'pickup') ? 'pay_at_pickup' : 'cod',
        'autoCoupon': !noCoupon, 'useCoins': useCoins,
        if (saved != null) 'addressId': addressId
        else 'guest': {'name': name.text.trim(), 'phone': phone.text.trim(), 'line1': line1.text.trim(), if (landmark.text.trim().isNotEmpty) 'landmark': landmark.text.trim(),
          'cityId': Api.instance.cityId, 'areaId': Place.instance.areaId},
      };

  bool get filled => saved != null || (name.text.trim().length >= 2 && phone.text.replaceAll(RegExp(r'\D'), '').length >= 10 && line1.text.trim().length >= 3);
  bool get ready => Cart.instance.lines.isNotEmpty && mayOrder && filled && shops.every((s) => s.method != null);

  /// Works out the total by itself, a moment after the last change.
  void _later() {
    _timer?.cancel();
    if (!mounted) return;
    final n = ++_ask;
    if (!ready) {
      setState(() { quote = null; quoting = false; });
      return;
    }
    setState(() => quoting = true);
    _timer = Timer(const Duration(milliseconds: 450), () async {
      Map<String, dynamic>? q;
      String? e;
      try {
        q = (await Api.instance.call('POST', '/checkout/quote', body: _body(shops)))['quote'] as Map<String, dynamic>;
      } catch (x) {
        if (mounted) e = friendlyError(x, ur: ur);
      }
      if (mounted && n == _ask) setState(() { quote = q; error = e; quoting = false; });
    });
  }

  Future<void> _place() async {
    setState(() { busy = true; error = null; });
    try {
      final r = await Api.instance.call('POST', '/checkout/place', body: _body(shops), headers: {'idempotency-key': idemKey});
      final who = phone.text.trim();
      if (!authed) await GuestOrders.remember('${r['orderNumber']}', who);
      idemKey = newIdempotencyKey(); // the next cart is a new order
      want.clear();
      await Cart.instance.clear();
      if (!mounted) return;
      setState(() => busy = false);
      OrdersScreen.refresh.value++;
      go(context, authed ? OrderDetailScreen(id: r['orderId'] as String, fresh: true) : OrderDetailScreen(number: '${r['orderNumber']}', phone: who, fresh: true));
      _who(); // the typed address is now saved in the account
      return;
    } catch (e) {
      if (mounted) setState(() => error = friendlyError(e, ur: ur));
    }
    if (mounted) setState(() => busy = false);
  }

  Widget _sum(String a, String b, {bool big = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(children: [
          Expanded(child: Text(a, style: TextStyle(fontSize: big ? 18 : 15, fontWeight: big ? FontWeight.w800 : FontWeight.normal))),
          Text(b, style: TextStyle(fontSize: big ? 20 : 15, fontWeight: big ? FontWeight.w800 : FontWeight.normal)),
        ]),
      );

  /// What was taken off, line by line, and the coins that can be used.
  List<Widget> _less() {
    final q = quote;
    if (q == null) return const [];
    num n(Object? x) => (x as num?) ?? 0;
    final coins = q['coins'] as Map?, usable = n(coins?['usable']), deal = n(q['dealDiscount']), coupon = n(q['couponDiscount']);
    final spent = n(coins?['used']) > 0 ? n(coins?['value']) : 0, rest = n(q['discountTotal']) - deal - coupon - spent;
    return [
      if (deal > 0) _sum(ur ? 'ڈیل کی رعایت' : 'Deal', '− ${rs(deal)}'),
      if (coupon > 0) _sum(ur ? 'کوپن' : 'Coupon', '− ${rs(coupon)}'),
      if (coupon > 0 && q['couponAuto'] == true) Align(alignment: AlignmentDirectional.centerStart, child: TextButton(onPressed: () { noCoupon = true; _changed(); }, child: Text(ur ? 'کوپن نہ لگائیں' : 'Do not use the coupon'))),
      if (spent > 0) _sum(ur ? 'کوائن' : 'Coins', '− ${rs(spent)}'),
      if (rest > 0) _sum(ur ? 'ڈیلیوری مفت' : 'Free delivery', '− ${rs(rest)}'),
      if (usable > 0) CheckboxListTile(contentPadding: EdgeInsets.zero, controlAffinity: ListTileControlAffinity.leading, value: useCoins, onChanged: (v) { useCoins = v ?? false; _changed(); },
          title: Text(ur ? '$usable کوائن لگائیں، ${rs(n(coins?['value']))} کم' : 'Use $usable coins, ${rs(n(coins?['value']))} less')),
    ];
  }

  /// "Add Rs 500 more, delivery is free."
  Widget _freeBar(_Shop s) {
    final o = s.options.where((x) => x['method'] == s.method).firstOrNull, above = o?['freeAbove'] as num?;
    if (!Flags.instance.surelyOn('free_delivery_bar') || above == null || above <= 0 || ((o?['charge'] as num?) ?? 0) == 0) return const SizedBox.shrink();
    final left = above - s.sum, done = left <= 0;
    return Container(margin: const EdgeInsets.only(top: 10), padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: done ? const Color(0xFFDDF7E8) : const Color(0xFFFFF3D1), borderRadius: BorderRadius.circular(16)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(done ? (ur ? 'اس دکان کی ڈیلیوری مفت' : 'Free delivery from this shop') : (ur ? 'اتنا اور لیں: ${rs(left)}، ڈیلیوری مفت' : 'Add ${rs(left)} more, delivery is free'), style: const TextStyle(color: zbNavy)),
          const SizedBox(height: 7),
          ClipRRect(borderRadius: BorderRadius.circular(8), child: LinearProgressIndicator(value: (s.sum / above).clamp(0, 1).toDouble(), minHeight: 7, color: done ? zbGreen : zbOrangeDeep, backgroundColor: const Color(0x22000000))),
        ]));
  }

  Widget _areaField() => PickField(label: ur ? 'علاقہ / محلہ' : 'Area', hint: ur ? 'اپنا علاقہ چنیں' : 'Choose your area', value: Place.instance.areaId,
      items: [for (final a in Place.instance.areas) (a['id'] as String, pickText(context, a['name_en'], a['name_ur']))], onChanged: Place.instance.choose);

  Widget _shopCard(_Shop s) => Panel(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [const Icon(Icons.storefront_outlined, size: 20), const SizedBox(width: 8), Expanded(child: Text(s.name, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)))]),
          for (final l in s.lines) ...[
            const Divider(height: 20, color: zbLine),
            Row(children: [
              ClipRRect(borderRadius: BorderRadius.circular(10), child: SizedBox(width: 58, height: 58, child: ProductImage(l.image))),
              const SizedBox(width: 12),
              Expanded(
                child: InkWell(
                  onTap: l.slug == null ? null : () => go(context, ProductScreen(slug: l.slug!)),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(pickText(context, l.title, l.titleUr), maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
                    if ((l.option ?? '').isNotEmpty) Text(l.option!, style: const TextStyle(color: zbSoft, fontSize: 13)),
                    Text(rs(l.unitPrice * l.qty), style: const TextStyle(fontWeight: FontWeight.w800)),
                  ]),
                ),
              ),
              QtyStepper(qty: l.qty, removable: true, onChanged: (n) => Cart.instance.setQty(l.variantId, n)),
            ]),
          ],
          if (s.options.isNotEmpty) const SizedBox(height: 6),
          for (final o in s.options)
            WayTile(
              selected: o['method'] == s.method,
              icon: o['method'] == 'pickup' ? Icons.storefront_outlined : Icons.local_shipping_outlined,
              title: methodText(o['method'] as String, ur),
              note: etaText(o, ur),
              price: (o['charge'] as num) == 0 || (o['freeAbove'] != null && s.sum >= (o['freeAbove'] as num)) ? (ur ? 'مفت' : 'Free') : rs(o['charge'] as num),
              onTap: () { setState(() => want[s.name] = o['method'] as String); _later(); },
            ),
          _freeBar(s),
          if (options != null && !s.options.any((o) => o['method'] != 'pickup')) ...[
            const SizedBox(height: 12),
            if (destArea != null || Place.instance.areas.isEmpty)
              Text(ur ? 'یہ دکان آپ کے علاقے میں گھر پر ڈیلیوری نہیں کرتی۔' : 'This shop does not deliver to your area.${s.options.isEmpty ? ' Remove these items or change the area.' : ''}', style: const TextStyle(color: zbSoft))
            else if (saved == null) ...[Text(ur ? 'گھر پر ڈیلیوری کے لیے اپنا علاقہ چنیں۔' : 'Choose your area to get home delivery.', style: const TextStyle(color: zbBlue)), const SizedBox(height: 10), _areaField()]
            else
              TextButton(onPressed: () { setState(() => addressId = null); _changed(); }, child: Text(ur ? 'نیا پتہ لکھیں جس میں علاقہ ہو' : 'Enter a new address with your area')),
          ],
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final cart = Cart.instance.lines;
    if (cart.isEmpty) {
      return Scaffold(appBar: AppBar(title: Text(ur ? 'کارٹ' : 'Cart')),
          body: EmptyBox(ur ? 'آپ کی کارٹ خالی ہے۔' : 'Your cart is empty.', icon: Icons.shopping_cart_outlined, action: ur ? 'خریداری شروع کریں' : 'Start shopping', onAction: () => RootScreen.tab.value = RootScreen.home));
    }
    final list = shops;
    final pickupOnly = list.every((s) => s.method == 'pickup');
    final label = ur ? 'آرڈر کریں' : 'Place order';
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'کارٹ' : 'Cart')),
      bottomNavigationBar: !mayOrder ? null : BottomAction(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (!ready) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(!filled ? (ur ? 'نام، موبائل اور پتہ لکھیں تو کل رقم آ جائے گی۔' : 'Fill in your name, mobile and address to see the total.') : (ur ? 'اپنا علاقہ چنیں۔' : 'Choose your area to continue.'), textAlign: TextAlign.center, style: const TextStyle(color: zbSoft))),
          FilledButton(onPressed: quote == null || busy || quoting ? null : _place,
              child: busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 3)) : Text(quote == null ? label : '$label · ${rs(quote!['grandTotal'] as num)}')),
        ]),
      ),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        for (final s in list) _shopCard(s),
        if (!mayOrder)
          Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(ur ? 'آرڈر کے لیے اکاؤنٹ بنائیں' : 'Create an account to order', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
            Text(ur ? 'صرف نام، ای میل، موبائل نمبر اور پاس ورڈ۔ آپ کی کارٹ محفوظ رہے گی۔' : 'Just your name, email, mobile number and a password. Your cart stays as it is.', style: const TextStyle(color: zbSoft)),
            const SizedBox(height: 14),
            FilledButton(onPressed: () => go(context, const AuthScreen(register: true)), child: Text(ur ? 'اکاؤنٹ بنائیں' : 'Create account')),
            const SizedBox(height: 8),
            OutlinedButton(onPressed: () => go(context, const AuthScreen()), child: Text(ur ? 'لاگ ان' : 'Log in')),
          ]))
        else
          Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(pickupOnly ? (ur ? 'آپ کی تفصیل' : 'Your details') : (ur ? 'کہاں بھیجیں؟' : 'Deliver to'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            if (authed && addresses.isNotEmpty) PickField(label: ur ? 'پتہ' : 'Address', hint: ur ? 'نیا پتہ' : 'New address', value: addressId ?? 'new',
                items: [for (final a in addresses) (a['id'] as String, '${a['recipient_name']} · ${a['line1']}'), ('new', ur ? 'نیا پتہ' : 'New address')],
                onChanged: (x) { setState(() => addressId = x == 'new' ? null : x); _changed(); }),
            if (saved == null) ...[
              if (authed && addresses.isNotEmpty) const SizedBox(height: 12),
              TextField(controller: name, textCapitalization: TextCapitalization.words, textInputAction: TextInputAction.next, autofillHints: const [AutofillHints.name], decoration: InputDecoration(labelText: ur ? 'نام' : 'Name')),
              const SizedBox(height: 12),
              TextField(controller: phone, keyboardType: TextInputType.phone, textInputAction: TextInputAction.next, autofillHints: const [AutofillHints.telephoneNumber], textDirection: TextDirection.ltr,
                  decoration: InputDecoration(labelText: ur ? 'موبائل نمبر' : 'Mobile number', hintText: '03XX XXXXXXX')),
              const SizedBox(height: 12),
              if (Place.instance.areas.isNotEmpty) ...[_areaField(), const SizedBox(height: 12)],
              TextField(controller: line1, textInputAction: TextInputAction.next, decoration: InputDecoration(labelText: ur ? 'گھر، گلی' : 'House and street')),
              const SizedBox(height: 12),
              TextField(controller: landmark, decoration: InputDecoration(labelText: ur ? 'قریب کی مشہور جگہ (اگر چاہیں)' : 'Nearby landmark (optional)')),
              if (!authed) Align(alignment: AlignmentDirectional.centerStart, child: TextButton(onPressed: () => go(context, const AuthScreen()), child: Text(ur ? 'اکاؤنٹ ہے؟ لاگ ان کریں' : 'Have an account? Log in'))),
            ],
          ])),
        Panel(child: Column(children: [
          _sum(ur ? 'سامان' : 'Items', rs(quote == null ? cart.fold<num>(0, (n, l) => n + l.unitPrice * l.qty) : quote!['itemsTotal'] as num)),
          _sum(ur ? 'ڈیلیوری' : 'Delivery', quote == null ? (quoting ? '…' : '—') : (quote!['shippingTotal'] as num) == 0 ? (ur ? 'مفت' : 'Free') : rs(quote!['shippingTotal'] as num)),
          ..._less(),
          if (((quote?['taxTotal'] as num?) ?? 0) > 0) _sum(ur ? 'ٹیکس' : 'Tax', rs(quote!['taxTotal'] as num)),
          const Divider(color: zbLine),
          _sum(ur ? 'کل' : 'Total', quote == null ? (quoting ? '…' : '—') : rs(quote!['grandTotal'] as num), big: true),
          Row(children: [const Icon(Icons.payments_outlined, size: 20, color: zbSoft), const SizedBox(width: 8),
            Text(pickupOnly ? (ur ? 'دکان پر ادائیگی' : 'Pay at the shop') : (ur ? 'سامان ملنے پر نقد ادائیگی' : 'Pay cash when it arrives'), style: const TextStyle(color: zbSoft))]),
        ])),
        if (error != null) Note(error!, bad: true),
      ]),
    );
  }
}
