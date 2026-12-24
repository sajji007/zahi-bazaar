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
import 'chat.dart';
import 'more.dart';

Color statusColor(String s) => const ['delivered', 'completed'].contains(s) ? zbGreen : isStopped(s) ? zbRed : s == 'pending' ? zbOrangeDeep : zbBlue;

class OrdersScreen extends StatefulWidget {
  const OrdersScreen({super.key});
  /// Goes up after an order is placed or changed, so the list is read again.
  static final ValueNotifier<int> refresh = ValueNotifier<int>(0);
  /// Which group is shown: '' all, wait, way, done, back.
  static final ValueNotifier<String> show = ValueNotifier<String>('');
  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  Future<Map<String, dynamic>> _load() async {
    final authed = await Api.instance.loggedIn;
    return {'authed': authed, 'guest': await GuestOrders.all(), 'orders': authed ? (await Api.instance.call('GET', '/orders?limit=50'))['orders'] : []};
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'میرے آرڈر' : 'My orders'), actions: [
        IconButton(tooltip: ur ? 'نمبر سے تلاش کریں' : 'Track by number', icon: const Icon(Icons.search), onPressed: () => go(context, const TrackScreen())),
      ]),
      body: ValueListenableBuilder<int>(
        valueListenable: OrdersScreen.refresh,
        builder: (context, n, _) => Loader(
          key: ValueKey(n),
          load: _load,
          builder: (context, d, _) {
            final orders = d['orders'] as List, guest = d['guest'] as List;
            if (orders.isEmpty && guest.isEmpty) {
              return d['authed'] == true
                  ? EmptyBox(ur ? 'ابھی کوئی آرڈر نہیں۔' : 'You have no orders yet.', action: ur ? 'خریداری شروع کریں' : 'Start shopping', onAction: () => RootScreen.tab.value = RootScreen.home)
                  : EmptyBox(ur ? 'اپنے آرڈر دیکھنے کے لیے لاگ ان کریں۔' : 'Log in to see your orders.', action: ur ? 'لاگ ان' : 'Log in', onAction: () => go(context, const AuthScreen()));
            }
            return ListView(padding: const EdgeInsets.all(16), children: [
              if (orders.isNotEmpty) ValueListenableBuilder<String>(
                valueListenable: OrdersScreen.show,
                builder: (context, show, _) {
                  final some = orders.where((o) => show.isEmpty || orderGroup(o as Map) == show).toList();
                  return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    SingleChildScrollView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.only(bottom: 10), child: Row(children: [
                      for (final (k, l) in [('', ur ? 'سب' : 'All'), ('wait', ur ? 'منظوری' : 'To confirm'), ('way', ur ? 'راستے میں' : 'On the way'), ('done', ur ? 'مل گئے' : 'Received'), ('back', ur ? 'واپس' : 'Returned')])
                        Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: ChoiceChip(showCheckmark: false, label: Text(l), selected: show == k, onSelected: (_) => OrdersScreen.show.value = k)),
                    ])),
                    if (some.isEmpty) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(ur ? 'اس حصے میں کوئی آرڈر نہیں۔' : 'No orders here.', style: const TextStyle(color: zbSoft))),
                    for (final o in some) _card(context, o as Map, ur),
                  ]);
                },
              ),
              for (final g in guest) Panel(padding: EdgeInsets.zero, child: ListTile(title: Text('${g['n']}', style: const TextStyle(fontWeight: FontWeight.w700)), subtitle: Text(dayText(g['at'] as String?, ur)), trailing: const Icon(Icons.chevron_right),
                  onTap: () => go(context, OrderDetailScreen(number: '${g['n']}', phone: '${g['phone']}')))),
            ]);
          },
        ),
      ),
    );
  }

  Widget _card(BuildContext context, Map o, bool ur) {
    final each = (o['shipment_statuses'] as List?) ?? [];
    final s = each.length == 1 ? '${each.first}' : '${o['status']}'; // one shop: show its exact step
    final names = (o['item_titles'] as List?) ?? [];
    final more = names.length > 1 ? (ur ? ' اور ${names.length - 1} مزید' : ' and ${names.length - 1} more') : '';
    return Panel(
      padding: EdgeInsets.zero,
      child: InkWell(
        onTap: () => go(context, OrderDetailScreen(id: o['id'] as String)),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(children: [
            ClipRRect(borderRadius: BorderRadius.circular(10), child: SizedBox(width: 58, height: 58, child: ProductImage(o['image_key'] as String?))),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(names.isEmpty ? '${o['order_number']}' : '${names.first}$more', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
              Text([o['stores'], dayText(o['placed_at'] as String?, ur)].where((x) => x != null && '$x'.isNotEmpty).join(' · '), style: const TextStyle(color: zbSoft, fontSize: 13)),
              const SizedBox(height: 4),
              Badge2(statusText(s, ur), statusColor(s)),
            ])),
            const SizedBox(width: 8),
            Text(rs(o['grand_total'] as num), style: const TextStyle(fontWeight: FontWeight.w800)),
          ]),
        ),
      ),
    );
  }
}

/// One order: by its id for a signed-in customer, or by order number and mobile number without an account.
class OrderDetailScreen extends StatelessWidget {
  const OrderDetailScreen({super.key, this.id, this.number, this.phone, this.fresh = false});
  final String? id, number, phone;
  final bool fresh;

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'آرڈر' : 'Order')),
      body: Loader(
        load: () => id != null ? Api.instance.call('GET', '/orders/$id') : Api.instance.call('POST', '/orders/track', body: {'orderNumber': number, 'phone': phone}),
        builder: (context, d, reload) {
          final o = d['order'] as Map;
          final subs = (d['sellerOrders'] as List).cast<Map<String, dynamic>>();
          return ListView(padding: const EdgeInsets.all(16), children: [
            if (fresh && subs.every((s) => s['status'] == 'pending')) Note(ur ? 'آرڈر ہو گیا! دکان جلد قبول کرے گی۔ فون پاس رکھیں۔' : 'Order placed. The shop will accept it soon. Keep your phone with you.', good: true),
            Text('${o['order_number']}', style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w800)),
            Text('${dayText(o['placed_at'] as String?, ur, time: true)} · ${ur ? 'کل' : 'Total'} ${rs(o['grand_total'] as num)}', style: const TextStyle(color: zbSoft)),
            const SizedBox(height: 12),
            Wrap(spacing: 8, runSpacing: 8, children: [
              if (id != null) FilledButton(onPressed: () => _again(context, id!), child: Text(ur ? 'دوبارہ منگوائیں' : 'Order again')),
              if (subs.any((s) => s['status'] != 'cancelled')) OutlinedButton(onPressed: () => openLink(context, 'https://wa.me/?text=${Uri.encodeComponent(receiptText(d as Map))}'), child: Text(ur ? 'رسید واٹس ایپ پر' : 'Receipt on WhatsApp')),
            ]),
            const SizedBox(height: 12),
            for (final s in subs) _SubOrder(s, (d['items'] as List).where((i) => i['seller_order_id'] == s['id']).toList(), own: id != null, reload: reload, back: ((d['returns'] as List?) ?? []).where((r) => r['seller_order_id'] == s['id']).firstOrNull as Map?),
          ]);
        },
      ),
    );
  }
}

/// Puts what can still be bought from this order into the cart, and says what cannot.
Future<void> _again(BuildContext context, String id) async {
  final ur = isUrdu(context), m = ScaffoldMessenger.of(context);
  try {
    final r = await Api.instance.call('GET', '/orders/$id/again') as Map;
    final lines = (r['lines'] as List).cast<Map<String, dynamic>>(), missing = (r['missing'] as List).join(', ');
    for (final l in lines) {
      await Cart.instance.add(CartLine(variantId: l['variantId'] as String, qty: l['qty'] as int, method: '${l['method']}', title: '${l['title']}', unitPrice: (l['unitPrice'] as num).toInt(),
          storeName: '${l['storeName']}', slug: l['slug'] as String?, image: l['image'] as String?, titleUr: l['titleUr'] as String?, storeSlug: l['storeSlug'] as String?,
          option: ((l['options'] as Map?) ?? {}).values.join(', ')));
    }
    if (context.mounted && lines.isNotEmpty) RootScreen.open(context, RootScreen.cart);
    if (missing.isNotEmpty) m.showSnackBar(SnackBar(content: Text('${ur ? 'یہ ابھی دستیاب نہیں' : 'Not available right now'}: $missing')));
  } catch (e) {
    m.showSnackBar(SnackBar(content: Text(friendlyError(e, ur: ur))));
  }
}

String receiptText(Map d) {
  final o = d['order'] as Map, out = <String>['*Zahi Bazaar*', 'Order ${o['order_number']}, ${dayText(o['placed_at'] as String?, false)}'];
  for (final s in (d['sellerOrders'] as List).where((s) => s['status'] != 'cancelled')) {
    out.addAll(['', '*${s['store_name']}*']);
    for (final i in (d['items'] as List).where((i) => i['seller_order_id'] == s['id'])) { out.add('${i['qty']} x ${i['title_snapshot']} = ${rs(i['line_total'] as num)}'); }
    out.add('Delivery: ${(s['shipping_charge'] as num) == 0 ? 'Free' : rs(s['shipping_charge'] as num)}');
  }
  return [...out, '', '*Total: ${rs(o['grand_total'] as num)}*'].join('\n');
}

class _SubOrder extends StatelessWidget {
  const _SubOrder(this.s, this.items, {required this.own, required this.reload, this.back});
  final Map? back;
  final Map<String, dynamic> s;
  final List<dynamic> items;
  final bool own;
  final Future<void> Function() reload;

  Future<void> _cancel(BuildContext context, bool ur) async {
    final sure = await showDialog<bool>(context: context, builder: (c) => AlertDialog(
          title: Text(ur ? 'یہ آرڈر منسوخ کریں؟' : 'Cancel this order?'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: Text(ur ? 'رہنے دیں' : 'Keep it')),
            TextButton(onPressed: () => Navigator.pop(c, true), child: Text(ur ? 'منسوخ کریں' : 'Cancel order', style: const TextStyle(color: zbRed))),
          ]));
    if (sure != true || !context.mounted) return;
    final m = ScaffoldMessenger.of(context);
    try {
      await Api.instance.call('POST', '/orders/sub/${s['id']}/cancel', body: {});
      OrdersScreen.refresh.value++;
      await reload();
    } catch (e) {
      m.showSnackBar(SnackBar(content: Text(friendlyError(e, ur: ur))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    final status = '${s['status']}', method = '${s['delivery_method']}';
    final (steps, at) = orderSteps(status, method, ur);
    final phone = s['store_phone'] as String?;
    return Panel(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Wrap(spacing: 10, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
          Text('${s['store_name']}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)), Badge2(statusText(status, ur), statusColor(status))]),
        if (at >= 0) Padding(padding: const EdgeInsets.symmetric(vertical: 14), child: StepBar(steps: steps, at: at, done: isDone(status))),
        if (s['confirmationCode'] != null) Container(
          width: double.infinity,
          margin: const EdgeInsets.symmetric(vertical: 8),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: zbSun, borderRadius: BorderRadius.circular(20)),
          child: Row(children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(method == 'pickup' ? (ur ? 'پک اپ کوڈ' : 'Pickup code') : (ur ? 'ڈیلیوری کوڈ' : 'Delivery code'), style: const TextStyle(fontWeight: FontWeight.w700)),
              Text(ur ? 'یہ کوڈ صرف سامان ہاتھ میں لینے کے بعد بتائیں۔' : 'Tell this code only when the goods are in your hands.', style: const TextStyle(fontSize: 13, color: zbNavy)),
            ])),
            const SizedBox(width: 12),
            Directionality(textDirection: TextDirection.ltr, child: Text('${s['confirmationCode']}', style: const TextStyle(fontSize: 28, letterSpacing: 4, fontWeight: FontWeight.w800))),
          ]),
        ),
        for (final i in items) Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Row(children: [Expanded(child: Text('${i['qty']} × ${i['title_snapshot']}')), Text(rs(i['line_total'] as num?))])),
        Row(children: [Expanded(child: Text(methodText(method, ur), style: const TextStyle(color: zbSoft))), Text((s['shipping_charge'] as num? ?? 0) == 0 ? (ur ? 'مفت' : 'Free') : rs(s['shipping_charge'] as num), style: const TextStyle(color: zbSoft))]),
        if ((s['cod_amount'] as num? ?? 0) > 0 && !isDone(status)) Padding(padding: const EdgeInsets.only(top: 6), child: Row(children: [
          Expanded(child: Text(ur ? 'نقد دینے ہیں' : 'Cash to pay', style: const TextStyle(fontWeight: FontWeight.w800))), Text(rs(s['cod_amount'] as num), style: const TextStyle(fontWeight: FontWeight.w800))])),
        if (method == 'pickup' && s['pickup_address'] != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text('${s['pickup_address']}', style: const TextStyle(color: zbSoft))),
        if (s['tracking_number'] != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text('${s['courier_name'] ?? 'Courier'}: ${s['tracking_number']}')),
        if (back != null) Padding(padding: const EdgeInsets.only(top: 10), child: Note(returnText('${back!['status']}', ur), good: back!['status'] == 'refunded')),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, children: [
          if (own && const ['delivered', 'completed'].contains(status) && returnable(items).isNotEmpty) OutlinedButton.icon(
            onPressed: () async {
              final sent = await Navigator.push<bool>(context, MaterialPageRoute<bool>(builder: (_) => ReturnScreen(sellerOrderId: '${s['id']}', items: returnable(items))));
              if (sent == true) await reload();
            },
            icon: const Icon(Icons.assignment_return_outlined, size: 20), label: Text(ur ? 'واپس کرنا ہے' : 'Return something')),
          if (own && Flags.instance.surelyOn('chat') && s['store_slug'] != null) OutlinedButton.icon(onPressed: () => askShop(context, '${s['store_slug']}'), icon: const Icon(Icons.chat_bubble_outline, size: 20), label: Text(ur ? 'دکان سے پوچھیں' : 'Ask the shop')),
          if (phone != null) ...[
            OutlinedButton.icon(onPressed: () => openLink(context, 'tel:$phone'), icon: const Icon(Icons.call_outlined, size: 20), label: Text(ur ? 'دکان کو کال' : 'Call the shop')),
            OutlinedButton.icon(onPressed: () => openLink(context, whatsappLink(phone, 'Assalam o Alaikum, Zahi Bazaar order ${s['sub_number']} ke baare mein baat karni hai.')), icon: const Icon(Icons.chat_outlined, size: 20), label: const Text('WhatsApp')),
          ],
          if (own && const ['pending', 'confirmed'].contains(status)) OutlinedButton(style: OutlinedButton.styleFrom(foregroundColor: zbRed), onPressed: () => _cancel(context, ur), child: Text(ur ? 'منسوخ کریں' : 'Cancel order')),
        ]),
      ]),
    );
  }
}

/// The order's road: the truck stands where the order is.
class StepBar extends StatelessWidget {
  const StepBar({super.key, required this.steps, required this.at, required this.done});
  final List<String> steps;
  final int at;
  final bool done;
  @override
  Widget build(BuildContext context) => Semantics(
        label: steps[at],
        child: Column(children: [
          LayoutBuilder(builder: (context, box) {
            final side = box.maxWidth / steps.length / 2, road = box.maxWidth - 2 * side;
            return TweenAnimationBuilder<double>(
              tween: Tween(begin: 0, end: done ? 1 : at / (steps.length - 1)),
              duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 900),
              curve: Curves.easeOutCubic,
              builder: (context, go, _) => SizedBox(height: 44, child: Stack(children: [
                PositionedDirectional(start: side, top: 17, child: Container(width: road, height: 10, decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8)))),
                PositionedDirectional(start: side, top: 17, child: Container(width: road * go, height: 10, decoration: BoxDecoration(color: zbOrange, borderRadius: BorderRadius.circular(8)))),
                PositionedDirectional(start: side + road * go - 21, top: 1, child: Container(width: 42, height: 42, decoration: BoxDecoration(color: zbNavy, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 3)),
                    child: Icon(done ? Icons.check_rounded : Icons.local_shipping_rounded, size: 20, color: Colors.white))),
              ])),
            );
          }),
          const SizedBox(height: 4),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [for (var i = 0; i < steps.length; i++)
            Expanded(child: Text(steps[i], textAlign: TextAlign.center, style: TextStyle(fontSize: 11.5, color: i <= at ? zbNavy : zbSoft, fontWeight: i == at ? FontWeight.w700 : FontWeight.w400)))]),
        ]),
      );
}

class TrackScreen extends StatefulWidget {
  const TrackScreen({super.key});
  @override
  State<TrackScreen> createState() => _TrackScreenState();
}

class _TrackScreenState extends State<TrackScreen> {
  final n = TextEditingController(), p = TextEditingController();
  @override
  void dispose() {
    n.dispose();
    p.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'آرڈر ٹریک کریں' : 'Track an order')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        TextField(controller: n, textDirection: TextDirection.ltr, textCapitalization: TextCapitalization.characters, decoration: InputDecoration(labelText: ur ? 'آرڈر نمبر' : 'Order number', hintText: 'ZB…')),
        const SizedBox(height: 12),
        TextField(controller: p, textDirection: TextDirection.ltr, keyboardType: TextInputType.phone, decoration: InputDecoration(labelText: ur ? 'وہی موبائل نمبر جس سے آرڈر کیا' : 'Mobile number used for the order', hintText: '03XX XXXXXXX')),
        const SizedBox(height: 16),
        FilledButton(onPressed: () { if (n.text.trim().length >= 5 && p.text.trim().length >= 10) go(context, OrderDetailScreen(number: n.text.trim(), phone: p.text.trim())); }, child: Text(ur ? 'آرڈر دیکھیں' : 'Show my order')),
      ]),
    );
  }
}
