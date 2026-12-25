import 'package:flutter/material.dart';
import '../api.dart';
import '../flags.dart';
import '../labels.dart';
import '../main.dart';
import '../widgets.dart';
import 'auth.dart';
import 'chat.dart';
import 'offers.dart';
import 'orders.dart';
import 'product.dart';

/// Products the customer saved for later.
class SavedScreen extends StatelessWidget {
  const SavedScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'محفوظ چیزیں' : 'Saved items')),
      body: Loader(
        load: () => Api.instance.call('GET', '/wishlist'),
        builder: (context, d, reload) {
          final items = (d['items'] as List).cast<Map<String, dynamic>>();
          if (items.isEmpty) return EmptyBox(ur ? 'ابھی کوئی چیز محفوظ نہیں۔' : 'You have not saved anything yet.', icon: Icons.favorite_border);
          return ListView(padding: const EdgeInsets.all(16), children: [
            for (final p in items) Panel(padding: EdgeInsets.zero, child: ListTile(
              leading: ClipRRect(borderRadius: BorderRadius.circular(8), child: SizedBox(width: 48, height: 48, child: ProductImage(p['image_key'] as String?))),
              title: Text(pickText(context, p['title_en'], p['title_ur']), style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text(p['available'] == true ? '${p['store_name']} · ${rs(p['price'] as num?)}' : (ur ? 'ابھی دستیاب نہیں' : 'Not available now')),
              trailing: IconButton(tooltip: ur ? 'ہٹائیں' : 'Remove', icon: const Icon(Icons.delete_outline, color: zbRed), onPressed: () async {
                final m = ScaffoldMessenger.of(context);
                try {
                  await Api.instance.call('DELETE', '/wishlist/${p['id']}');
                  await reload();
                } catch (e) {
                  m.showSnackBar(SnackBar(content: Text(friendlyError(e, ur: ur))));
                }
              }),
              onTap: p['available'] == true ? () => go(context, ProductScreen(slug: p['slug'] as String)) : null,
            )),
          ]);
        },
      ),
    );
  }
}

/// The heart on a product page.
class SaveButton extends StatefulWidget {
  const SaveButton({super.key, required this.productId});
  final String productId;
  @override
  State<SaveButton> createState() => _SaveButtonState();
}

class _SaveButtonState extends State<SaveButton> {
  bool saved = false;
  @override
  void initState() {
    super.initState();
    _read();
  }

  Future<void> _read() async {
    if (!Flags.instance.surelyOn('wishlist')) return;
    try {
      if (!await Api.instance.loggedIn) return;
      final d = await Api.instance.call('GET', '/wishlist');
      if (mounted) setState(() => saved = (d['items'] as List).any((i) => i['id'] == widget.productId));
    } catch (_) {/* the heart simply stays empty */}
  }

  @override
  Widget build(BuildContext context) {
    if (!Flags.instance.surelyOn('wishlist')) return const SizedBox.shrink();
    final ur = isUrdu(context);
    return IconButton(
      tooltip: saved ? (ur ? 'محفوظ ہے' : 'Saved') : (ur ? 'بعد کے لیے رکھیں' : 'Save for later'),
      icon: Icon(saved ? Icons.favorite : Icons.favorite_border),
      onPressed: () async {
        if (!await Api.instance.loggedIn) {
          if (context.mounted) go(context, const AuthScreen());
          return;
        }
        final next = !saved;
        setState(() => saved = next);
        try {
          await Api.instance.call(next ? 'PUT' : 'DELETE', '/wishlist/${widget.productId}');
        } catch (_) {
          if (mounted) setState(() => saved = !next);
        }
      },
    );
  }
}

/// News about orders, returns and answers. Opening the list marks everything as read.
class MessagesScreen extends StatelessWidget {
  const MessagesScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'پیغامات' : 'Messages')),
      body: Loader(
        load: () async {
          final d = await Api.instance.call('GET', '/notifications?limit=50');
          try {
            await Api.instance.call('POST', '/notifications/read-all');
          } catch (_) {}
          return d;
        },
        builder: (context, d, _) {
          final list = d['notifications'] as List;
          if (list.isEmpty) return EmptyBox(ur ? 'ابھی کوئی پیغام نہیں۔' : 'No messages yet.', icon: Icons.notifications_none);
          return ListView(padding: const EdgeInsets.all(16), children: [
            for (final n in list) Panel(padding: EdgeInsets.zero, child: ListTile(
              leading: Icon(n['read_at'] == null ? Icons.circle_notifications : Icons.notifications_none, color: n['read_at'] == null ? zbOrangeDeep : zbSoft),
              title: Text('${n['title']}', style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text('${n['body'] ?? ''}\n${dayText(n['created_at'] as String?, ur, time: true)}'),
              onTap: '${n['event']}'.startsWith('offer.') ? offerTap(context, (n['data'] as Map?)?['page']) : n['event'] == 'chat.message' && (n['data'] as Map?)?['shop'] != true ? () => go(context, ChatScreen(id: '${n['data']['chatId']}')) : '${n['event']}'.startsWith('order.') && (n['data'] as Map?)?['orderId'] != null ? () => go(context, OrderDetailScreen(id: '${n['data']['orderId']}')) : null,
            )),
          ]);
        },
      ),
    );
  }
}

const _ticketText = <String, (String, String)>{
  'open': ('Sent', 'بھیج دیا'), 'assigned': ('We are working on it', 'ہم دیکھ رہے ہیں'), 'waiting_customer': ('We answered', 'جواب آ گیا'),
  'resolved': ('Solved', 'حل ہو گیا'), 'closed': ('Closed', 'بند'),
};

/// Questions and complaints to Zahi Bazaar, and the answers.
class HelpScreen extends StatefulWidget {
  const HelpScreen({super.key});
  @override
  State<HelpScreen> createState() => _HelpScreenState();
}

class _HelpScreenState extends State<HelpScreen> {
  final subject = TextEditingController(), message = TextEditingController();
  String category = 'order';
  bool busy = false;
  String? note;
  bool bad = false;
  int turn = 0;

  @override
  void dispose() {
    subject.dispose();
    message.dispose();
    super.dispose();
  }

  Future<void> _send(bool ur) async {
    if (subject.text.trim().length < 3 || message.text.trim().length < 3) {
      setState(() { bad = true; note = ur ? 'مختصر اور پوری بات، دونوں لکھیں۔' : 'Write both a short title and the details.'; });
      return;
    }
    setState(() { busy = true; note = null; });
    try {
      await Api.instance.call('POST', '/support/tickets', body: {'category': category, 'subject': subject.text.trim(), 'message': message.text.trim()});
      if (!mounted) return;
      subject.clear();
      message.clear();
      setState(() { bad = false; turn++; note = ur ? 'آپ کا پیغام مل گیا۔ جواب یہیں آئے گا۔' : 'We got your message. The answer will come here.'; });
    } catch (e) {
      if (mounted) setState(() { bad = true; note = friendlyError(e, ur: ur); });
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'مدد اور شکایت' : 'Help and complaints')),
      body: Loader(
        key: ValueKey(turn),
        load: () => Api.instance.call('GET', '/support/tickets'),
        builder: (context, d, reload) => ListView(padding: const EdgeInsets.all(16), children: [
          if (note != null) Note(note!, bad: bad, good: !bad),
          Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            PickField(label: ur ? 'کس بارے میں؟' : 'What is it about?', hint: '', value: category, onChanged: (v) => setState(() => category = v ?? 'other'), items: [
              ('order', ur ? 'میرا آرڈر' : 'My order'), ('delivery', ur ? 'ڈیلیوری' : 'Delivery'), ('refund', ur ? 'رقم کی واپسی' : 'Money back'),
              ('seller', ur ? 'کوئی دکان' : 'A shop'), ('account', ur ? 'میرا اکاؤنٹ' : 'My account'), ('other', ur ? 'کچھ اور' : 'Something else'),
            ]),
            const SizedBox(height: 12),
            TextField(controller: subject, maxLength: 150, decoration: InputDecoration(labelText: ur ? 'مختصر' : 'In short', counterText: '')),
            const SizedBox(height: 12),
            TextField(controller: message, minLines: 3, maxLines: 6, decoration: InputDecoration(labelText: ur ? 'پوری بات' : 'Tell us more')),
            const SizedBox(height: 12),
            FilledButton(onPressed: busy ? null : () => _send(ur), child: Text(ur ? 'بھیجیں' : 'Send')),
          ])),
          for (final t in d['tickets'] as List) Panel(padding: EdgeInsets.zero, child: ListTile(
            title: Text('${t['subject']}', style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: Text('${t['ticket_number']} · ${ur ? _ticketText[t['status']]?.$2 ?? '' : _ticketText[t['status']]?.$1 ?? ''}'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => go(context, TicketScreen(id: '${t['id']}')),
          )),
        ]),
      ),
    );
  }
}

class TicketScreen extends StatefulWidget {
  const TicketScreen({super.key, required this.id});
  final String id;
  @override
  State<TicketScreen> createState() => _TicketScreenState();
}

class _TicketScreenState extends State<TicketScreen> {
  final text = TextEditingController();
  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'مدد' : 'Help')),
      body: Loader(
        load: () => Api.instance.call('GET', '/support/tickets/${widget.id}'),
        builder: (context, d, reload) => ListView(padding: const EdgeInsets.all(16), children: [
          Text('${d['ticket']['subject']}', style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
          const SizedBox(height: 10),
          for (final m in d['messages'] as List) Align(
            alignment: m['mine'] == true ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
            child: Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(12),
              constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .8),
              decoration: BoxDecoration(color: m['mine'] == true ? const Color(0xFFFFE9A0) : const Color(0xFFF3F3F6), borderRadius: BorderRadius.circular(12)),
              child: Text('${m['body']}'),
            ),
          ),
          if (d['ticket']['status'] != 'closed') ...[
            TextField(controller: text, minLines: 2, maxLines: 5, decoration: InputDecoration(labelText: ur ? 'پیغام' : 'Message')),
            const SizedBox(height: 10),
            FilledButton(
              onPressed: () async {
                if (text.text.trim().isEmpty) return;
                final m = ScaffoldMessenger.of(context);
                try {
                  await Api.instance.call('POST', '/support/tickets/${widget.id}/messages', body: {'body': text.text.trim()});
                  text.clear();
                  await reload();
                } catch (e) {
                  m.showSnackBar(SnackBar(content: Text(friendlyError(e, ur: ur))));
                }
              },
              child: Text(ur ? 'بھیجیں' : 'Send'),
            ),
          ],
        ]),
      ),
    );
  }
}

const _reasons = <(String, String)>[
  ('Damaged or broken', 'ٹوٹی یا خراب ہے'), ('Not what I ordered', 'یہ وہ چیز نہیں جو منگوائی تھی'), ('Wrong size or colour', 'سائز یا رنگ غلط ہے'),
  ('Not as described', 'جیسا لکھا تھا ویسا نہیں'), ('Other', 'کوئی اور وجہ'),
];
const _returnText = <String, (String, String)>{
  'requested': ('The shop is looking at your return', 'دکان آپ کی واپسی دیکھ رہی ہے'),
  'support_review': ('Zahi Bazaar is deciding on your return', 'زاہی بازار آپ کی واپسی کا فیصلہ کر رہا ہے'),
  'received': ('Return accepted. Your money is on its way.', 'واپسی منظور۔ آپ کی رقم واپس ہو رہی ہے۔'),
  'refunded': ('Your money was paid back', 'آپ کی رقم واپس کر دی گئی'),
  'rejected': ('Your return was not accepted', 'واپسی منظور نہیں ہوئی'),
};
String returnText(String status, bool ur) => ur ? _returnText[status]?.$2 ?? status : _returnText[status]?.$1 ?? status;

int _left(Map i) => ((i['qty'] as num?) ?? 0).toInt() - ((i['cancelled_qty'] as num?) ?? 0).toInt() - ((i['returned_qty'] as num?) ?? 0).toInt();
List<Map<String, dynamic>> returnable(List<dynamic> items) => items.cast<Map<String, dynamic>>().where((i) => i['returnable'] == true && _left(i) > 0).toList();

/// Which items go back, how many, and why.
class ReturnScreen extends StatefulWidget {
  const ReturnScreen({super.key, required this.sellerOrderId, required this.items});
  final String sellerOrderId;
  final List<Map<String, dynamic>> items;
  @override
  State<ReturnScreen> createState() => _ReturnScreenState();
}

class _ReturnScreenState extends State<ReturnScreen> {
  final details = TextEditingController();
  late final Map<String, int> qty = {for (final i in widget.items) '${i['id']}': widget.items.length == 1 ? _left(i) : 0};
  String why = _reasons.first.$1;
  bool busy = false;
  String? error;
  @override
  void dispose() {
    details.dispose();
    super.dispose();
  }

  Future<void> _send(bool ur) async {
    setState(() { busy = true; error = null; });
    try {
      await Api.instance.call('POST', '/orders/sub/${widget.sellerOrderId}/returns', body: {
        'reason': why,
        if (details.text.trim().isNotEmpty) 'details': details.text.trim(),
        'items': [for (final e in qty.entries) if (e.value > 0) {'orderItemId': e.key, 'qty': e.value}],
      });
      OrdersScreen.refresh.value++;
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() { error = friendlyError(e, ur: ur); busy = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'واپس کرنا ہے' : 'Return something')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        for (final i in widget.items) CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          value: qty['${i['id']}']! > 0,
          onChanged: (v) => setState(() => qty['${i['id']}'] = v == true ? _left(i) : 0),
          title: Text('${i['title_snapshot']}'),
          secondary: _left(i) > 1 && qty['${i['id']}']! > 0 ? QtyStepper(qty: qty['${i['id']}']!, max: _left(i), onChanged: (n) => setState(() => qty['${i['id']}'] = n)) : null,
        ),
        const SizedBox(height: 12),
        PickField(label: ur ? 'وجہ' : 'Reason', hint: '', value: why, onChanged: (v) => setState(() => why = v ?? 'Other'), items: [for (final r in _reasons) (r.$1, ur ? r.$2 : r.$1)]),
        const SizedBox(height: 12),
        TextField(controller: details, minLines: 2, maxLines: 5, decoration: InputDecoration(labelText: ur ? 'کچھ اور بتانا ہو تو لکھیں' : 'Anything else we should know (optional)')),
        const SizedBox(height: 14),
        if (error != null) Note(error!, bad: true),
        FilledButton(onPressed: busy || qty.values.every((n) => n == 0) ? null : () => _send(ur), child: Text(ur ? 'درخواست بھیجیں' : 'Send request')),
      ]),
    );
  }
}

/// Which news may ring. The list of messages keeps everything.
class RingScreen extends StatelessWidget {
  const RingScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    final names = <String, (String, String)>{
      'orders': ur ? ('آرڈر کی خبر', 'قبول ہوا، نکلا، پہنچا') : ('Order news', 'Confirmed, on the way, delivered'),
      'chat': ur ? ('دکان کا جواب', 'چیٹ کا نیا پیغام') : ('Replies from shops', 'New chat messages'),
      'offers': ur ? ('آفر اور کوپن', 'قیمت کم، سیل، پسند کی دکان') : ('Offers and coupons', 'Price drops, sales, shops you follow'),
      'other': ur ? ('باقی خبریں', 'مدد، اکاؤنٹ وغیرہ') : ('Everything else', 'Help, account and so on'),
    };
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'اطلاعات' : 'Notifications')),
      body: Loader(
        load: () => Api.instance.call('GET', '/notifications/kinds?app=customer'),
        builder: (context, d, reload) => ListView(padding: const EdgeInsets.all(16), children: [
          Text(ur ? 'جو بند کریں گے اس پر فون نہیں بجے گا۔ خبر پیغامات کی فہرست میں رہے گی۔' : 'What you switch off will not ring your phone. It still stays in the list of messages.'),
          const SizedBox(height: 12),
          Panel(padding: EdgeInsets.zero, child: Column(children: [
            for (final k in (d['kinds'] as List)) SwitchListTile(
              value: k['on'] == true, activeTrackColor: zbGreen, title: Text(names[k['key']]?.$1 ?? '${k['key']}', style: const TextStyle(fontWeight: FontWeight.w700)), subtitle: Text(names[k['key']]?.$2 ?? ''),
              onChanged: (v) async {
                final m = ScaffoldMessenger.of(context);
                try {
                  await Api.instance.call('PUT', '/notifications/kinds', body: {'app': 'customer', 'key': k['key'], 'on': v});
                } catch (e) {
                  m.showSnackBar(SnackBar(content: Text(friendlyError(e, ur: ur))));
                }
                await reload();
              },
            ),
          ])),
        ]),
      ),
    );
  }
}

/// A newer version of this app is out: one tap gets it.
class UpdateCard extends StatefulWidget {
  const UpdateCard({super.key});
  @override
  State<UpdateCard> createState() => _UpdateCardState();
}

class _UpdateCardState extends State<UpdateCard> {
  Map<dynamic, dynamic>? to;
  @override
  void initState() {
    super.initState();
    _ask();
  }

  Future<void> _ask() async {
    try {
      final a = ((await Api.instance.call('GET', '/apps')) as Map)['customer'] as Map;
      if (mounted && (a['code'] as num) > Flags.appBuild) setState(() => to = a);
    } catch (_) {/* no internet, or the demo: nothing to say */}
  }

  @override
  Widget build(BuildContext context) {
    if (to == null) return const SizedBox.shrink();
    final ur = isUrdu(context);
    return Container(margin: const EdgeInsets.only(bottom: 12), padding: const EdgeInsets.all(16), decoration: BoxDecoration(color: zbSun, borderRadius: BorderRadius.circular(18)), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(ur ? 'نئی اپڈیٹ آ گئی (${to!['name']})' : 'A new version is here (${to!['name']})', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
      Text(ur ? 'پرانی کے اوپر لگ جائے گی، لاگ اِن محفوظ رہے گا۔' : 'It goes over the old one. You stay logged in.'),
      const SizedBox(height: 10),
      FilledButton(onPressed: () => openLink(context, '${to!['url']}'), child: Text(ur ? 'اپڈیٹ کریں' : 'Update')),
    ]));
  }
}
