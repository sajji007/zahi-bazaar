import 'dart:async';
import 'package:flutter/material.dart';
import '../api.dart';
import '../labels.dart';
import '../main.dart';
import '../widgets.dart';
import 'auth.dart';
import 'more.dart';
import 'product.dart';
import 'store.dart';

/// Opens the conversation with a shop, after a login when needed. [about] is the item the question is about.
Future<void> askShop(BuildContext context, String storeSlug, {String? productSlug, String? about}) async {
  final m = ScaffoldMessenger.of(context), nav = Navigator.of(context), ur = isUrdu(context);
  if (!await Api.instance.loggedIn) {
    await nav.push(MaterialPageRoute<void>(builder: (_) => const AuthScreen()));
    if (!await Api.instance.loggedIn) return;
  }
  try {
    final r = await Api.instance.call('POST', '/chats', body: {'storeSlug': storeSlug});
    unawaited(nav.push(MaterialPageRoute<void>(builder: (_) => ChatScreen(id: '${r['id']}', productSlug: productSlug, about: about))));
  } catch (e) {
    m.showSnackBar(SnackBar(content: Text(friendlyError(e, ur: ur))));
  }
}

/// All conversations with shops.
class ChatsScreen extends StatelessWidget {
  const ChatsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'دکانوں سے بات چیت' : 'Chats with shops')),
      body: Loader(
        load: () => Api.instance.call('GET', '/chats'),
        builder: (context, d, reload) {
          final list = (d['chats'] as List).cast<Map<String, dynamic>>();
          if (list.isEmpty) return EmptyBox(ur ? 'کسی چیز پر “دکان سے پوچھیں” دبائیں، بات یہاں آ جائے گی۔' : 'Press “Ask the shop” on any item and the conversation appears here.', icon: Icons.chat_bubble_outline);
          return ListView(padding: const EdgeInsets.all(16), children: [
            Panel(padding: EdgeInsets.zero, child: Column(children: [
              for (final c in list) ListTile(
                leading: ShopLogo('${c['name']}', logoKey: c['logo_key'] as String?, size: 46),
                title: Text('${c['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text('${c['last_text'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis),
                trailing: ((c['unread'] as num?) ?? 0) > 0 ? Badge2('${c['unread']}', zbRed) : Text(dayText(c['last_at'] as String?, ur), style: const TextStyle(color: zbSoft, fontSize: 12)),
                onTap: () async { await Navigator.push(context, MaterialPageRoute<void>(builder: (_) => ChatScreen(id: '${c['id']}'))); await reload(); },
              ),
            ])),
          ]);
        },
      ),
    );
  }
}

/// One conversation. New messages are asked for every few seconds while it is open.
class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key, required this.id, this.productSlug, this.about});
  final String id;
  final String? productSlug, about;
  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> with WidgetsBindingObserver {
  final text = TextEditingController(), scroll = ScrollController();
  final List<Map<String, dynamic>> messages = [];
  Map<String, dynamic>? room;
  Object? error;
  late String? product = widget.productSlug;
  bool busy = false, asking = false, front = true;
  int last = 0;
  Timer? timer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _ask();
    timer = Timer.periodic(const Duration(seconds: 4), (_) { if (front) _ask(); });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) => front = s == AppLifecycleState.resumed;

  @override
  void dispose() {
    timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    text.dispose();
    scroll.dispose();
    super.dispose();
  }

  void _add(Map<String, dynamic> m) {
    final id = int.tryParse('${m['id']}') ?? 0;
    if (messages.any((x) => '${x['id']}' == '${m['id']}')) return;
    messages.add(m);
    if (id > last) last = id;
  }

  void _toEnd() => WidgetsBinding.instance.addPostFrameCallback((_) { if (scroll.hasClients) scroll.jumpTo(scroll.position.maxScrollExtent); });

  Future<void> _ask() async {
    if (asking) return;
    asking = true;
    try {
      final r = await Api.instance.call('GET', '/chats/${widget.id}?after=$last') as Map<String, dynamic>;
      if (!mounted) return;
      final before = messages.length;
      setState(() { room = r; error = null; for (final m in r['messages'] as List) { _add(m as Map<String, dynamic>); } });
      if (messages.length != before) _toEnd();
    } catch (e) {
      if (mounted && room == null) setState(() => error = e);
    } finally {
      asking = false;
    }
  }

  Future<void> _send(String words) async {
    if (words.trim().isEmpty || busy) return;
    final m = ScaffoldMessenger.of(context), ur = isUrdu(context);
    setState(() => busy = true);
    try {
      final r = await Api.instance.call('POST', '/chats/${widget.id}', body: {'body': words.trim(), if (product != null) 'productSlug': product});
      if (!mounted) return;
      setState(() {
        _add({...(r['message'] as Map).cast<String, dynamic>(), if (product != null) ...{'product_slug': product, 'title_en': widget.about}});
        product = null;
        text.clear();
      });
      _toEnd();
    } catch (e) {
      m.showSnackBar(SnackBar(content: Text(friendlyError(e, ur: ur))));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  /// The customer can stop a shop from writing, and allow it again. Orders are not touched.
  Future<void> _block(bool on) async {
    final m = ScaffoldMessenger.of(context), ur = isUrdu(context);
    if (on) {
      final yes = await showDialog<bool>(context: context, builder: (c) => AlertDialog(
        title: Text(ur ? 'اس دکان کو بلاک کریں؟' : 'Block this shop?'),
        content: Text(ur ? 'یہ دکان آپ کو چیٹ میں پیغام نہیں بھیج سکے گی۔ آپ کے آرڈر چلتے رہیں گے۔' : 'This shop can no longer write to you in the chat. Your orders go on as before.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: Text(ur ? 'نہیں' : 'Cancel')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(ur ? 'بلاک کریں' : 'Block')),
        ],
      ));
      if (yes != true || !mounted) return;
    }
    try {
      final r = await Api.instance.call('POST', '/chats/${widget.id}/block', body: {'blocked': on}) as Map<String, dynamic>;
      if (mounted) setState(() => room = {...?room, ...r});
    } catch (e) {
      m.showSnackBar(SnackBar(content: Text(friendlyError(e, ur: ur))));
    }
  }

  Widget _bubble(Map<String, dynamic> m, bool ur) {
    final mine = m['from_shop'] == room!['shop'];
    return Align(
      alignment: mine ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 9),
        constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .8),
        decoration: BoxDecoration(color: mine ? const Color(0xFF2F5BFF) : zbGrey, borderRadius: BorderRadiusDirectional.only(topStart: const Radius.circular(18), topEnd: const Radius.circular(18), bottomStart: Radius.circular(mine ? 18 : 5), bottomEnd: Radius.circular(mine ? 5 : 18))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          if (m['product_slug'] != null) InkWell(
            onTap: () => go(context, ProductScreen(slug: '${m['product_slug']}')),
            child: Padding(padding: const EdgeInsets.only(bottom: 4), child: Text(pickText(context, m['title_en'], m['title_ur']), style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: mine ? const Color(0xFFFFE9A0) : zbBlue, decoration: TextDecoration.underline, decorationColor: mine ? const Color(0xFFFFE9A0) : zbBlue))),
          ),
          Text('${m['body']}', style: TextStyle(color: mine ? Colors.white : zbInk)),
          Text(dayText(m['created_at'] as String?, ur, time: true), style: TextStyle(fontSize: 11, color: mine ? const Color(0xFFD5DEF0) : zbSoft)),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context), r = room;
    if (r == null) {
      return Scaffold(appBar: AppBar(), body: error == null ? const Center(child: CircularProgressIndicator())
          : EmptyBox(friendlyError(error!, ur: ur), icon: Icons.wifi_off_rounded, action: ur ? 'دوبارہ کوشش کریں' : 'Try again', onAction: () { setState(() => error = null); _ask(); }));
    }
    final quick = ur ? const ['کیا یہ موجود ہے؟', 'کب تک پہنچے گا؟', 'قیمت کم ہو سکتی ہے؟'] : const ['Is this available?', 'How long will delivery take?', 'Can the price be lower?'];
    return Scaffold(
      appBar: AppBar(title: Text('${r['name']}', overflow: TextOverflow.ellipsis), actions: [
        if (r['shop'] != true) IconButton(tooltip: ur ? 'شکایت کریں' : 'Report a problem', icon: const Icon(Icons.flag_outlined), onPressed: () => go(context, const HelpScreen())),
        if (r['shop'] != true) IconButton(tooltip: ur ? 'دکان' : 'Shop', icon: const Icon(Icons.storefront_outlined), onPressed: () => go(context, StoreScreen(slug: '${r['storeSlug']}'))),
        if (r['shop'] != true) PopupMenuButton<bool>(tooltip: ur ? 'مزید' : 'More', onSelected: _block, itemBuilder: (_) => [
          PopupMenuItem(value: r['blockedByMe'] != true, child: Row(children: [
            Icon(r['blockedByMe'] == true ? Icons.lock_open_rounded : Icons.block_rounded, size: 20, color: r['blockedByMe'] == true ? zbInk : zbRed), const SizedBox(width: 10),
            Flexible(child: Text(r['blockedByMe'] == true ? (ur ? 'بلاک ختم کریں' : 'Unblock this shop') : (ur ? 'دکان کو بلاک کریں' : 'Block this shop'))),
          ])),
        ]),
      ]),
      body: SafeArea(
        child: Column(children: [
          Expanded(child: messages.isEmpty
              ? EmptyBox(ur ? 'سوال لکھیں، دکان جواب دے گی۔ پیسے یا کوڈ کبھی چیٹ پر نہ دیں۔' : 'Write your question and the shop will answer. Never send money or codes in chat.', icon: Icons.chat_bubble_outline)
              : ListView(controller: scroll, padding: const EdgeInsets.all(14), children: [for (final m in messages) _bubble(m, ur)])),
          if (r['blocked'] == true)
            Padding(padding: const EdgeInsets.all(14), child: r['blockedByMe'] == true
                ? Column(mainAxisSize: MainAxisSize.min, children: [
                    Text(ur ? 'آپ نے اس دکان کو بلاک کیا ہے۔ یہ آپ کو پیغام نہیں بھیج سکتی۔' : 'You blocked this shop. It cannot write to you.', textAlign: TextAlign.center, style: const TextStyle(color: zbSoft)),
                    TextButton(onPressed: () => _block(false), child: Text(ur ? 'بلاک ختم کریں' : 'Unblock')),
                  ])
                : Text(ur ? 'یہ بات چیت بند کر دی گئی ہے۔' : 'This conversation has been closed.', style: const TextStyle(color: zbSoft)))
          else ...[
            if (messages.isEmpty) SizedBox(height: ur ? 54 : 46, child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
              for (final q in quick) Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: ActionChip(label: Text(q), onPressed: () => _send(q)))])),
            if (product != null && widget.about != null) Container(color: zbSun, width: double.infinity, padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                child: Text('${ur ? 'اس چیز کے بارے میں' : 'About'}: ${widget.about}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))),
            Material(color: Colors.white, child: Padding(padding: const EdgeInsets.all(10), child: Row(children: [
              Expanded(child: TextField(controller: text, minLines: 1, maxLines: 4, maxLength: 1000, textInputAction: TextInputAction.send, onSubmitted: _send, decoration: InputDecoration(hintText: ur ? 'پیغام لکھیں' : 'Write a message', counterText: ''))),
              const SizedBox(width: 8),
              IconButton.filled(tooltip: ur ? 'بھیجیں' : 'Send', onPressed: busy ? null : () => _send(text.text), icon: const Icon(Icons.send_rounded)),
            ]))),
          ],
        ]),
      ),
    );
  }
}
