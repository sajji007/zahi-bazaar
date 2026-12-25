import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../api.dart';
import '../flags.dart';
import '../main.dart';
import '../widgets.dart';
import 'auth.dart';
import 'product.dart';
import 'store.dart';

/// Asks for a login only when something is pressed that needs one.
Future<bool> member(BuildContext c) async {
  if (await Api.instance.loggedIn) return true;
  if (c.mounted) go(c, const AuthScreen());
  return false;
}

Future<bool> sendIt(BuildContext c, String method, String path, {Map<String, dynamic>? body}) async {
  final m = ScaffoldMessenger.of(c), ur = isUrdu(c);
  try {
    await Api.instance.call(method, path, body: body);
    return true;
  } catch (e) {
    m.showSnackBar(SnackBar(content: Text(friendlyError(e, ur: ur))));
    return false;
  }
}

String shortDay(Object? d) {
  final t = DateTime.tryParse('$d')?.toLocal();
  return t == null ? '' : '${t.day}/${t.month}/${t.year}';
}

String whenText(Object? d) {
  final t = DateTime.tryParse('$d')?.toLocal();
  if (t == null) return '';
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  return '${t.day}/${t.month}, $h:${t.minute.toString().padLeft(2, '0')} ${t.hour < 12 ? 'am' : 'pm'}';
}

String couponValue(Map c, bool ur) => c['kind'] == 'free_delivery' ? (ur ? 'مفت ڈیلیوری' : 'Free delivery')
    : c['kind'] == 'percentage' ? (ur ? '${(c['value_bps'] as num) / 100}٪ رعایت' : '${((c['value_bps'] as num) / 100).toStringAsFixed((c['value_bps'] as num) % 100 == 0 ? 0 : 1)}% off')
    : (ur ? '${rs(c['value_amount'] as num?)} رعایت' : '${rs(c['value_amount'] as num?)} off');

/// One coupon: what it gives, its terms, and "Collect".
class CouponTicket extends StatefulWidget {
  const CouponTicket(this.c, {super.key, this.mine = false, this.collected = false, this.onDone});
  final Map<String, dynamic> c;
  final bool mine, collected;
  final VoidCallback? onDone;
  @override
  State<CouponTicket> createState() => _CouponTicketState();
}

class _CouponTicketState extends State<CouponTicket> {
  bool got = false, busy = false;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context), c = widget.c, min = (c['min_order'] as num?) ?? 0;
    final terms = [
      '${c['store_name'] ?? (ur ? 'ہر دکان پر' : 'In every shop')}',
      if (c['min_qty'] != null) ur ? '${c['min_qty']} یا زیادہ: ${c['product_title']}' : '${c['min_qty']} or more: ${c['product_title']}',
      if (min > 0) ur ? '${rs(min)} سے اوپر' : 'above ${rs(min)}',
      if (c['max_discount'] != null) ur ? 'زیادہ سے زیادہ ${rs(c['max_discount'] as num)}' : 'at most ${rs(c['max_discount'] as num)}',
      if (c['ends_at'] != null) ur ? '${shortDay(c['ends_at'])} تک' : 'until ${shortDay(c['ends_at'])}',
    ].join(' · ');
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(color: const Color(0xFFFFF3D1), borderRadius: BorderRadius.circular(18)),
      child: Row(children: [
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(couponValue(c, ur), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: zbNavy)),
          Text(terms, style: const TextStyle(fontSize: 13, color: Color(0xFF5A4710))),
        ])),
        const SizedBox(width: 10),
        if (widget.mine)
          TextButton(onPressed: () => c['product_slug'] != null ? go(context, ProductScreen(slug: '${c['product_slug']}')) : c['store_slug'] != null ? go(context, StoreScreen(slug: '${c['store_slug']}')) : Navigator.popUntil(context, (r) => r.isFirst),
              child: Text(ur ? 'خریدیں' : 'Shop'))
        else if (got || widget.collected)
          Row(mainAxisSize: MainAxisSize.min, children: [const Icon(Icons.check_rounded, size: 18, color: zbGreen), Text(ur ? 'مل گیا' : 'Yours', style: const TextStyle(color: zbGreen, fontWeight: FontWeight.w700))])
        else
          FilledButton(
            style: FilledButton.styleFrom(minimumSize: const Size(0, 40), padding: const EdgeInsets.symmetric(horizontal: 16)),
            onPressed: busy ? null : () async {
              if (!await member(context) || !context.mounted) return;
              setState(() => busy = true);
              final ok = await sendIt(context, 'POST', '/offers/coupons/${c['id']}/collect');
              if (mounted) setState(() { busy = false; got = ok; });
              if (ok) widget.onDone?.call();
            },
            child: Text(ur ? 'لے لیں' : 'Collect'),
          ),
      ]),
    );
  }
}

/// "Any 3 for Rs. X". The cart takes the discount off by itself.
class DealBox extends StatelessWidget {
  const DealBox(this.d, {super.key, this.here});
  final Map<String, dynamic> d;
  final String? here;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context), others = [for (final i in (d['items'] as List?) ?? []) if (i['slug'] != here) i as Map<String, dynamic>];
    return Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(ur ? 'کوئی بھی ${d['qty']}، صرف ${rs(d['price'] as num)}' : 'Any ${d['qty']} for ${rs(d['price'] as num)}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
      Text(ur ? 'کارٹ میں رعایت خود لگے گی' : 'The cart takes the discount off by itself', style: const TextStyle(color: zbSoft)),
      if (others.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (final i in others.take(8)) Padding(padding: const EdgeInsetsDirectional.only(end: 10), child: InkWell(onTap: () => go(context, ProductScreen(slug: '${i['slug']}')), child: SizedBox(width: 96, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          ClipRRect(borderRadius: BorderRadius.circular(16), child: SizedBox(width: 96, height: 96, child: ProductImage(i['image_key'] as String?))),
          Text(pickText(context, i['title_en'], i['title_ur']), maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13)),
          Text(rs(i['price'] as num?), style: const TextStyle(fontWeight: FontWeight.w800)),
        ])))),
      ]))),
    ]));
  }
}

class RemindButton extends StatefulWidget {
  const RemindButton({super.key, required this.productId, this.on = false});
  final String productId;
  final bool on;
  @override
  State<RemindButton> createState() => _RemindButtonState();
}

class _RemindButtonState extends State<RemindButton> {
  bool? pressed;
  bool get on => pressed ?? widget.on;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return OutlinedButton.icon(
      onPressed: () async {
        if (!await member(context) || !context.mounted) return;
        final next = !on;
        if (await sendIt(context, 'PUT', '/offers/remind/${widget.productId}', body: {'on': next}) && mounted) setState(() => pressed = next);
      },
      icon: Icon(on ? Icons.check_rounded : Icons.notifications_none_rounded, size: 18),
      label: Text(on ? (ur ? 'یاد دلائیں گے' : 'We will remind you') : (ur ? 'یاد دلا دیں' : 'Remind me')),
    );
  }
}

/// Sales of the next days, on the home page. Nothing coming, nothing shown.
class ComingSales extends StatefulWidget {
  const ComingSales({super.key});
  @override
  State<ComingSales> createState() => _ComingSalesState();
}

class _ComingSalesState extends State<ComingSales> {
  late final Future<dynamic> load = Flags.instance.surelyOn('upcoming_sales') ? Api.instance.call('GET', '/offers/coming?city=${Api.instance.city ?? ''}') : Future<dynamic>.value(null);
  @override
  Widget build(BuildContext context) => FutureBuilder<dynamic>(future: load, builder: (context, s) {
        final ur = isUrdu(context), items = (((s.data as Map?)?['items'] as List?) ?? []).cast<Map<String, dynamic>>();
        if (items.isEmpty) return const SizedBox.shrink();
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SectionHead(ur ? 'آنے والی سیل' : 'Starting soon'),
          SingleChildScrollView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), child: Row(children: [
            for (final p in items) Padding(padding: const EdgeInsetsDirectional.only(end: 10), child: SizedBox(width: 290, child: Panel(margin: EdgeInsets.zero, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              InkWell(onTap: () => go(context, ProductScreen(slug: '${p['slug']}')), child: Row(children: [
                ClipRRect(borderRadius: BorderRadius.circular(16), child: SizedBox(width: 72, height: 72, child: ProductImage(p['image_key'] as String?))),
                const SizedBox(width: 12),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(pickText(context, p['title_en'], p['title_ur']), maxLines: 2, overflow: TextOverflow.ellipsis),
                  Text(rs(p['coming_price'] as num?), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
                ])),
              ])),
              const SizedBox(height: 10),
              Wrap(spacing: 10, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                if (DateTime.tryParse('${p['starts_at']}') != null) CountdownText(DateTime.parse('${p['starts_at']}')),
                RemindButton(productId: '${p['id']}', on: p['reminded'] == true),
              ]),
            ])))),
          ])),
        ]);
      });
}

/// Used, PTA, warranty and money-back: only what is true for this item.
class Marks extends StatelessWidget {
  const Marks(this.about, {super.key, required this.promise, required this.days});
  final Map? about;
  final bool promise;
  final Object? days;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context), w = about?['warranty'] as Map?, months = (w?['months'] as num?)?.toInt();
    const green = Color(0xFFDDF7E8), amber = Color(0xFFFFF3D1);
    final length = months == null ? '' : months % 12 == 0 ? (ur ? '${months ~/ 12} سال ' : '${months ~/ 12} year${months > 12 ? 's' : ''} ') : (ur ? '$months مہینے ' : '$months months ');
    final marks = <(IconData, String, Color)>[
      if (about?['condition'] == 'used') (Icons.recycling_rounded, ur ? 'استعمال شدہ' : 'Used', amber),
      if (about?['condition'] == 'refurbished') (Icons.build_outlined, ur ? 'مرمت شدہ' : 'Refurbished', amber),
      if (about?['pta'] == 'approved') (Icons.verified_outlined, ur ? 'پی ٹی اے منظور شدہ' : 'PTA approved', green),
      if (about?['pta'] == 'not_approved') (Icons.phone_android_rounded, ur ? 'پی ٹی اے منظور نہیں' : 'Not PTA approved', amber),
      if (w?['kind'] == 'company') (Icons.shield_outlined, '$length${ur ? 'کمپنی کی وارنٹی' : 'company warranty'}', green),
      if (w?['kind'] == 'shop') (Icons.shield_outlined, '$length${ur ? 'دکان کی وارنٹی' : 'shop warranty'}', green),
      if (w?['kind'] == 'none') (Icons.shield_outlined, ur ? 'وارنٹی نہیں' : 'No warranty', Colors.white),
      if (promise) (Icons.payments_outlined, ur ? 'غلط یا خراب نکلے تو پیسے واپس ($days دن)' : 'Money back if wrong or broken ($days days)', green),
    ];
    if (marks.isEmpty) return const SizedBox.shrink();
    return Padding(padding: const EdgeInsets.only(bottom: 12), child: Wrap(spacing: 8, runSpacing: 8, children: [
      for (final (icon, text, color) in marks) Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6), decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(20)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [Icon(icon, size: 17, color: zbNavy), const SizedBox(width: 6), Flexible(child: Text(text, style: const TextStyle(color: zbNavy, fontSize: 14, fontWeight: FontWeight.w600)))])),
    ]));
  }
}

class SpecTable extends StatelessWidget {
  const SpecTable(this.about, {super.key});
  final Map? about;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context), brand = about?['brand'] as Map?, specs = ((about?['specs'] as List?) ?? []).cast<Map>();
    if (brand == null && specs.isEmpty) return const SizedBox.shrink();
    Widget row(String a, String b) => Padding(padding: const EdgeInsets.symmetric(vertical: 7), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Expanded(flex: 2, child: Text(a, style: const TextStyle(color: zbSoft))), Expanded(flex: 3, child: Text(b, style: const TextStyle(fontWeight: FontWeight.w600)))]));
    return Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(ur ? 'تفصیلات' : 'Specifications', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
      if (brand != null) row(ur ? 'برانڈ' : 'Brand', '${brand['name']}'),
      for (final s in specs) row('${ur ? s['ur'] : s['en']}', '${s['value']}'),
    ]));
  }
}

class CheckedShop extends StatelessWidget {
  const CheckedShop({super.key});
  @override
  Widget build(BuildContext context) => Container(padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 2), decoration: BoxDecoration(color: zbGreen, borderRadius: BorderRadius.circular(20)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [const Icon(Icons.check_rounded, size: 14, color: Colors.white), const SizedBox(width: 3), Text(isUrdu(context) ? 'اصلی دکان' : 'Checked shop', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600))]));
}

class FollowButton extends StatefulWidget {
  const FollowButton({super.key, required this.slug, required this.followers, required this.following});
  final String slug;
  final int followers;
  final bool following;
  @override
  State<FollowButton> createState() => _FollowButtonState();
}

class _FollowButtonState extends State<FollowButton> {
  bool? now;
  bool get on => now ?? widget.following;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return OutlinedButton.icon(
      onPressed: () async {
        if (!await member(context) || !context.mounted) return;
        final next = !on;
        if (await sendIt(context, 'PUT', '/follows/${widget.slug}', body: {'on': next}) && mounted) setState(() => now = next);
      },
      icon: Icon(on ? Icons.check_rounded : Icons.favorite_border_rounded, size: 18),
      label: Text('${on ? (ur ? 'فالو کر رہے ہیں' : 'Following') : (ur ? 'فالو کریں' : 'Follow')}${widget.followers > 0 ? ' · ${widget.followers}' : ''}'),
    );
  }
}

/// "I need 200 of these": a small form; the shop answers with its price.
Future<void> askForMany(BuildContext context, String productId) async {
  if (!await member(context) || !context.mounted) return;
  final ur = isUrdu(context), qty = TextEditingController(), note = TextEditingController(), m = ScaffoldMessenger.of(context);
  await showModalBottomSheet<void>(context: context, isScrollControlled: true, showDragHandle: true, builder: (c) => Padding(
    padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(c).bottom),
    child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(ur ? 'زیادہ سامان کا ریٹ' : 'A price for many pieces', style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
      const SizedBox(height: 14),
      TextField(controller: qty, keyboardType: TextInputType.number, inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(4)], decoration: InputDecoration(labelText: ur ? 'کتنے چاہییں' : 'How many')),
      const SizedBox(height: 12),
      TextField(controller: note, maxLength: 300, decoration: InputDecoration(labelText: ur ? 'دکان کے لیے بات (اگر چاہیں)' : 'Note for the shop (optional)')),
      FilledButton(onPressed: () async {
        final n = int.tryParse(qty.text) ?? 0;
        if (n < 2 || n > 1000) { m.showSnackBar(SnackBar(content: Text(ur ? 'دو سے ہزار تک کی تعداد لکھیں' : 'Write a number from 2 to 1000'))); return; }
        final nav = Navigator.of(c);
        if (await sendIt(c, 'POST', '/bulk-requests', body: {'productId': productId, 'qty': n, if (note.text.trim().isNotEmpty) 'note': note.text.trim()})) {
          nav.pop();
          m.showSnackBar(SnackBar(content: Text(ur ? 'دکان کو بھیج دیا۔ جواب کی خبر ملے گی۔' : 'Sent. You will hear when the shop answers.')));
        }
      }, child: Text(ur ? 'دکان سے پوچھیں' : 'Ask the shop')),
    ]),
  ));
}

/// Coupons, coins and "bring a friend".
class OffersScreen extends StatelessWidget {
  const OffersScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    const head = TextStyle(fontSize: 19, fontWeight: FontWeight.w800);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'کوپن اور آفر' : 'Coupons and offers')),
      body: Loader(load: () => Api.instance.call('GET', '/offers/mine'), builder: (context, d, reload) {
        final mine = (d['mine'] as List).cast<Map<String, dynamic>>(), open = (d['open'] as List).cast<Map<String, dynamic>>(), coins = d['coins'] as Map?, friend = d['friend'] as Map?;
        return ListView(padding: const EdgeInsets.all(16), children: [
          if (coins != null) Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ur ? 'میرے کوائن' : 'My coins', style: const TextStyle(color: zbSoft)),
            Text('${coins['balance']}  =  ${rs((coins['balance'] as num) * (coins['value'] as num))}', style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800)),
            Text(ur ? 'آرڈر میں کارٹ کے صفحے پر لگائیں۔' : 'Use them in the cart.', style: const TextStyle(color: zbSoft)),
          ])),
          if (friend != null) Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ur ? 'دوست کو لائیں' : 'Bring a friend', style: head),
            Text(ur ? 'دوست کا پہلا آرڈر پہنچے تو آپ کو ${rs(friend['forMe'] as num)} کا کوپن۔' : 'When your friend\'s first order has arrived, you get a ${rs(friend['forMe'] as num)} coupon.'),
            const SizedBox(height: 10),
            Row(children: [
              Expanded(child: Text('${friend['code']}', textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 24, letterSpacing: 3, fontWeight: FontWeight.w800))),
              FilledButton(onPressed: () => openLink(context, 'https://wa.me/?text=${Uri.encodeComponent('${ur ? 'زاہی بازار پر میری طرف سے آئیں' : 'Join me on Zahi Bazaar'} https://zahi.pk/register?ref=${friend['code']}')}'), child: const Text('WhatsApp')),
            ]),
          ])),
          Text(ur ? 'میرے کوپن' : 'My coupons', style: head),
          const SizedBox(height: 8),
          if (mine.isEmpty) Padding(padding: const EdgeInsets.only(bottom: 14), child: Text(ur ? 'ابھی کوئی کوپن نہیں۔' : 'You have no coupons yet.'))
          else ...[Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(ur ? 'سب سے اچھا کوپن کارٹ میں خود لگ جاتا ہے۔' : 'The cart takes the best one by itself.')), for (final c in mine) CouponTicket(c, key: ValueKey(c['id']), mine: true)],
          if (open.isNotEmpty) ...[Text(ur ? 'یہ بھی لے سکتے ہیں' : 'You can collect these', style: head), const SizedBox(height: 8), for (final c in open) CouponTicket(c, key: ValueKey(c['id']), onDone: reload)],
        ]);
      }),
    );
  }
}

class FollowsScreen extends StatelessWidget {
  const FollowsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'میری پسند کی دکانیں' : 'Shops you follow')),
      body: Loader(load: () => Api.instance.call('GET', '/follows'), builder: (context, d, reload) {
        final list = (d['stores'] as List).cast<Map<String, dynamic>>();
        if (list.isEmpty) return EmptyBox(ur ? 'کسی دکان کو فالو کریں، نیا سامان آتے ہی خبر ملے گی۔' : 'Follow a shop and hear when it has something new.', icon: Icons.storefront_outlined);
        return ListView(padding: const EdgeInsets.all(16), children: [
          for (final s in list) Panel(padding: EdgeInsets.zero, child: ListTile(
            leading: ShopLogo('${s['name']}', logoKey: s['logo_key'] as String?, size: 44),
            title: Text(pickText(context, s['name'], s['name_ur']), style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: Text(ur ? '${s['items']} چیزیں' : '${s['items']} items'),
            trailing: TextButton(onPressed: () async { if (await sendIt(context, 'PUT', '/follows/${s['slug']}', body: {'on': false})) await reload(); }, child: Text(ur ? 'چھوڑ دیں' : 'Unfollow')),
            onTap: () => go(context, StoreScreen(slug: '${s['slug']}')),
          )),
        ]);
      }),
    );
  }
}

/// Prices asked for many pieces, and the shop's answers.
class RequestsScreen extends StatelessWidget {
  const RequestsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    final names = {'open': (ur ? 'دکان کے جواب کا انتظار' : 'Waiting for the shop', const Color(0xFF666275)), 'quoted': (ur ? 'دکان نے ریٹ دے دیا' : 'The shop has answered', zbOrangeDeep), 'accepted': (ur ? 'طے ہو گیا' : 'Agreed', zbGreen),
      'declined': (ur ? 'دکان ریٹ نہیں دے سکی' : 'The shop cannot give a price', zbRed), 'closed': (ur ? 'بند' : 'Closed', const Color(0xFF666275))};
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'زیادہ سامان کے ریٹ' : 'Prices for many pieces')),
      body: Loader(load: () => Api.instance.call('GET', '/bulk-requests'), builder: (context, d, reload) {
        final list = (d['requests'] as List).cast<Map<String, dynamic>>();
        if (list.isEmpty) return EmptyBox(ur ? 'ابھی کوئی درخواست نہیں۔ کسی چیز کے صفحے پر ”ریٹ پوچھیں“ دبائیں۔' : 'Nothing here yet. Press “Ask for a price” on an item.', icon: Icons.inventory_2_outlined);
        return ListView(padding: const EdgeInsets.all(16), children: [for (final r in list) Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(pickText(context, r['title_en'], r['title_ur']), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
          Text('${r['store_name']} · ${r['qty']} ${ur ? 'عدد' : 'pieces'}', style: const TextStyle(color: zbSoft)),
          const SizedBox(height: 6),
          Badge2((names['${r['status']}'] ?? names['closed']!).$1, (names['${r['status']}'] ?? names['closed']!).$2),
          if (r['unit_price'] != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text('${ur ? 'ایک کی قیمت' : 'Each'} ${rs(r['unit_price'] as num)}, ${ur ? 'کل' : 'together'} ${rs((r['unit_price'] as num) * (r['qty'] as num))}', style: const TextStyle(fontWeight: FontWeight.w700))),
          if ('${r['seller_note'] ?? ''}'.isNotEmpty) Text('${r['seller_note']}', style: const TextStyle(color: zbSoft)),
          if (r['status'] == 'quoted') Padding(padding: const EdgeInsets.only(top: 10), child: Row(children: [
            Expanded(child: FilledButton(onPressed: () async { if (await sendIt(context, 'POST', '/bulk-requests/${r['id']}/accept') && context.mounted) go(context, ProductScreen(slug: '${r['slug']}', qty: (r['qty'] as num).toInt())); }, child: Text(ur ? 'منظور، آرڈر کریں' : 'Accept and order'))),
            const SizedBox(width: 8),
            OutlinedButton(onPressed: () async { if (await sendIt(context, 'POST', '/bulk-requests/${r['id']}/decline')) await reload(); }, child: Text(ur ? 'نہیں' : 'No')),
          ])),
          if (r['status'] == 'accepted' && (DateTime.tryParse('${r['price_until']}')?.isAfter(DateTime.now()) ?? false)) Padding(padding: const EdgeInsets.only(top: 10), child: FilledButton(onPressed: () => go(context, ProductScreen(slug: '${r['slug']}', qty: (r['qty'] as num).toInt())), child: Text(ur ? 'آرڈر کریں' : 'Order'))),
        ]))]);
      }),
    );
  }
}

/// Opens what a message about an offer is about ("/p/sugar-1-kg", "/store/x", "/account/offers").
VoidCallback? offerTap(BuildContext c, Object? page) {
  final p = '${page ?? ''}'.split('?').first.split('/');
  if (p.length < 3) return null;
  final Widget? w = p[1] == 'p' ? ProductScreen(slug: p[2]) : p[1] == 'store' ? StoreScreen(slug: p[2]) : p[1] == 'account' ? (p[2] == 'requests' ? const RequestsScreen() : const OffersScreen()) : null;
  return w == null ? null : () => go(c, w);
}
