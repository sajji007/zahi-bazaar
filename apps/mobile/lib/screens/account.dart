import 'package:flutter/material.dart';
import '../api.dart';
import '../demo.dart';
import '../flags.dart';
import '../labels.dart';
import '../main.dart';
import '../root.dart';
import '../widgets.dart';
import 'auth.dart';
import 'chat.dart';
import 'more.dart';
import 'offers.dart';
import 'orders.dart';
import 'shop_server.dart';

class AccountScreen extends StatelessWidget {
  const AccountScreen({super.key});

  Future<Map<String, dynamic>> _load() async {
    final api = Api.instance;
    String? help;
    try {
      final u = ((await api.call('GET', '/config'))['settings'] as Map?)?['support_whatsapp'];
      if (u is String && u.startsWith('https://')) help = u;
    } catch (_) {}
    if (!await api.loggedIn) return {'help': help};
    try {
      final me = await api.call('GET', '/auth/me');
      return {'help': help, 'user': me['user'], 'roles': [for (final r in (me['roles'] as List?) ?? []) r['role']], 'addresses': (await api.call('GET', '/me/addresses'))['addresses'], 'orders': (await api.call('GET', '/orders?limit=50'))['orders']};
    } on ApiException catch (e) {
      if (e.code == 'unauthenticated') return {'help': help};
      rethrow;
    }
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    final on = Flags.instance.on;
    Widget row(IconData i, String t, VoidCallback f, {Color? color, String? end}) => ListTile(
          leading: Icon(i, color: color ?? zbNavy), title: Text(t, style: TextStyle(color: color)), trailing: end == null ? const Icon(Icons.chevron_right) : Text(end, style: const TextStyle(color: zbSoft, fontSize: 14)), onTap: f);
    void web(String path) => openLink(context, '$buildApiUrl$path');
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'اکاؤنٹ' : 'Account')),
      body: Loader(
        load: _load,
        builder: (context, d, reload) {
          final user = d['user'] as Map?;
          final addresses = (d['addresses'] as List?) ?? [];
          final rider = ((d['roles'] as List?) ?? []).any((r) => '$r' == 'rider');
          final seller = ((d['roles'] as List?) ?? []).any((r) => '$r'.startsWith('seller_'));
          return ListView(padding: const EdgeInsets.all(16), children: [
            const UpdateCard(),
            if (user != null)
              Container(margin: const EdgeInsets.only(bottom: 12), padding: const EdgeInsets.all(18), decoration: BoxDecoration(color: zbViolet, borderRadius: BorderRadius.circular(18)), child: Row(children: [
                CircleAvatar(radius: 28, backgroundColor: zbSun, foregroundColor: zbNavy, child: Text('${user['full_name']}'.isEmpty ? '?' : '${user['full_name']}'.substring(0, 1).toUpperCase(), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800))),
                const SizedBox(width: 14), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${user['full_name']}', style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w800)),
                Directionality(textDirection: TextDirection.ltr, child: Text('${user['phone'] ?? user['email'] ?? ''}', style: const TextStyle(color: Color(0xFFDCD0FF))))]))]))
            else
              Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(ur ? 'آرڈر کرنے اور ٹریک کرنے کے لیے اکاؤنٹ بنائیں۔' : 'Create an account to order and follow your orders.', style: const TextStyle(fontSize: 16)),
                const SizedBox(height: 14),
                FilledButton(onPressed: () => go(context, const AuthScreen(register: true)), child: Text(ur ? 'اکاؤنٹ بنائیں' : 'Create account')),
                const SizedBox(height: 8),
                OutlinedButton(onPressed: () => go(context, const AuthScreen()), child: Text(ur ? 'لاگ ان' : 'Log in')),
              ])),
            if (user != null) _OrderRow((d['orders'] as List?) ?? []),
            if (user != null && Flags.instance.emailCodes.value) Panel(padding: EdgeInsets.zero, child: ListTile(
              leading: const Icon(Icons.mail_outline, color: zbBlue),
              title: Text(user['email'] == null ? (ur ? 'ای میل شامل کریں' : 'Add your email') : '${user['email']}', maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text(user['email'] == null ? (ur ? 'لاگ ان اور پاس ورڈ بھولنے پر کام آئے گی' : 'For logging in and a forgotten password') : user['email_verified_at'] == null ? (ur ? 'تصدیق باقی ہے' : 'Not confirmed yet') : (ur ? 'تصدیق شدہ' : 'Confirmed')),
              trailing: const Icon(Icons.chevron_right), onTap: () async { await Navigator.push(context, MaterialPageRoute<void>(builder: (_) => EmailScreen(email: user['email'] as String?, confirmed: user['email_verified_at'] != null))); await reload(); })),
            Panel(padding: EdgeInsets.zero, child: Column(children: [
              if (user == null) row(Icons.inventory_2_outlined, ur ? 'میرے آرڈر' : 'My orders', () => RootScreen.tab.value = RootScreen.orders),
              if (user != null && !Demo.instance.on.value) ...[
                if (Flags.instance.surelyOn('chat')) row(Icons.chat_bubble_outline, ur ? 'دکانوں سے بات چیت' : 'Chats with shops', () => go(context, const ChatsScreen())),
                row(Icons.notifications_none, ur ? 'پیغامات' : 'Messages', () => go(context, const MessagesScreen())),
                row(Icons.notifications_active_outlined, ur ? 'اطلاعات آن / آف' : 'Notifications on / off', () => go(context, const RingScreen())),
                if (Flags.instance.surelyOn('coupons') || Flags.instance.surelyOn('loyalty_program') || Flags.instance.surelyOn('referral_system')) row(Icons.local_offer_outlined, ur ? 'کوپن اور آفر' : 'Coupons and offers', () => go(context, const OffersScreen())),
                if (Flags.instance.surelyOn('follow_shops')) row(Icons.storefront_outlined, ur ? 'میری پسند کی دکانیں' : 'Shops you follow', () => go(context, const FollowsScreen())),
                if (Flags.instance.surelyOn('bulk_requests')) row(Icons.inventory_2_outlined, ur ? 'زیادہ سامان کے ریٹ' : 'Prices for many pieces', () => go(context, const RequestsScreen())),
                if (Flags.instance.surelyOn('wishlist')) row(Icons.favorite_border, ur ? 'محفوظ چیزیں' : 'Saved items', () => go(context, const SavedScreen())),
                if (Flags.instance.surelyOn('customer_support')) row(Icons.support_agent, ur ? 'مدد اور شکایت' : 'Help and complaints', () => go(context, const HelpScreen())),
              ],
              if (user == null) row(Icons.search, ur ? 'آرڈر ٹریک کریں' : 'Track an order', () => go(context, const TrackScreen())),
              if (on('show_sell_link')) row(Icons.storefront_outlined, seller ? (ur ? 'میری دکان' : 'My shop') : (ur ? 'اپنی دکان کھولیں' : 'Open your shop'), () => openWorkApp(context, 'seller')),
              if (user != null && Flags.instance.surelyOn('rider_registration')) row(Icons.two_wheeler, rider ? (ur ? 'میری ڈیلیوریاں' : 'My deliveries') : (ur ? 'رائیڈر بنیں' : 'Become a rider'), () => openWorkApp(context, 'rider')),
              if (d['help'] != null) row(Icons.chat_outlined, ur ? 'واٹس ایپ پر مدد' : 'Help on WhatsApp', () => openLink(context, d['help'] as String)),
              row(Icons.language, ur ? 'زبان' : 'Language', () => setAppLanguage(ur ? 'en' : 'ur'), end: ur ? 'اردو' : 'English'),
            ])),
            if (addresses.isNotEmpty) Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ur ? 'میرے پتے' : 'My addresses', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
              for (final a in addresses) Row(children: [
                Expanded(child: Padding(padding: const EdgeInsets.only(top: 10), child: Text('${a['recipient_name']}\n${[a['line1'], a['area_name'], a['city_name']].where((x) => x != null).join(', ')}'))),
                if (!Demo.instance.on.value) IconButton(tooltip: ur ? 'ہٹائیں' : 'Remove', icon: const Icon(Icons.delete_outline, color: zbRed), onPressed: () async {
                  final m = ScaffoldMessenger.of(context);
                  try {
                    await Api.instance.call('DELETE', '/me/addresses/${a['id']}');
                    await reload();
                  } catch (e) {
                    m.showSnackBar(SnackBar(content: Text(friendlyError(e, ur: ur))));
                  }
                }),
              ]),
            ])),
            if (on('show_policy_links')) Panel(padding: EdgeInsets.zero, child: Column(children: [
              row(Icons.description_outlined, ur ? 'شرائط' : 'Terms', () => web('/legal/terms')),
              row(Icons.lock_outline, ur ? 'رازداری' : 'Privacy', () => web('/legal/privacy')),
              row(Icons.assignment_return_outlined, ur ? 'واپسی کی پالیسی' : 'Returns', () => web('/legal/returns')),
            ])),
            if (user != null) Panel(padding: EdgeInsets.zero, child: Column(children: [
              row(Icons.logout, ur ? 'لاگ آؤٹ' : 'Log out', Api.instance.logout),
              row(Icons.delete_forever_outlined, ur ? 'اکاؤنٹ ختم کریں' : 'Delete my account', () => go(context, const DeleteAccountScreen()), color: zbRed),
            ])),
            if (wifiTools || devTools && Demo.instance.on.value) Panel(padding: EdgeInsets.zero, child: Column(children: [
              if (wifiTools) row(Icons.wifi, 'Shop server (WiFi)', () => go(context, const ShopServerScreen()), end: Api.instance.shopServer.value == null ? 'Test' : 'On'),
              if (Demo.instance.on.value) row(Icons.cloud_outlined, 'Leave demo (use the real server)', () => Api.instance.setDemo(false)),
            ])),
            const Text('Zahi Bazaar · A Product of Zahi Tech', textAlign: TextAlign.center, style: TextStyle(color: zbSoft, fontSize: 13)),
          ]);
        },
      ),
    );
  }
}

/// Four short ways into the orders, with how many wait there.
class _OrderRow extends StatelessWidget {
  const _OrderRow(this.orders);
  final List<dynamic> orders;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    void open(String k) { OrdersScreen.show.value = k; RootScreen.tab.value = RootScreen.orders; }
    Widget one(String k, IconData i, String t) {
      final n = k == 'wait' || k == 'way' ? orders.where((o) => orderGroup(o as Map) == k).length : 0;
      return Expanded(child: InkWell(borderRadius: BorderRadius.circular(10), onTap: () => open(k), child: Padding(padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 2), child: Column(children: [
        Badge(isLabelVisible: n > 0, label: Text('$n'), child: Icon(i, color: zbNavy, size: 27)), const SizedBox(height: 5),
        Text(t, maxLines: 2, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, height: 1.3))]))));
    }
    return Panel(padding: const EdgeInsets.fromLTRB(8, 4, 8, 8), child: Column(children: [
      Padding(padding: const EdgeInsetsDirectional.only(start: 8), child: Row(children: [Expanded(child: Text(ur ? 'میرے آرڈر' : 'My orders', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700))), TextButton(onPressed: () => open(''), child: Text(ur ? 'سب دیکھیں' : 'See all'))])),
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        one('wait', Icons.payments_outlined, ur ? 'منظوری' : 'To confirm'), one('way', Icons.local_shipping_outlined, ur ? 'راستے میں' : 'On the way'),
        one('done', Icons.star_outline_rounded, ur ? 'مل گئے' : 'Received'), one('back', Icons.assignment_return_outlined, ur ? 'واپس' : 'Returned')]),
    ]));
  }
}

/// Asks for the account to be deleted (Google Play requires this inside the app).
class DeleteAccountScreen extends StatefulWidget {
  const DeleteAccountScreen({super.key});
  @override
  State<DeleteAccountScreen> createState() => _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends State<DeleteAccountScreen> {
  bool sure = false, busy = false, done = false;
  String? error;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'اکاؤنٹ ختم کریں' : 'Delete my account')),
      body: done ? EmptyBox(ur ? 'درخواست مل گئی۔ آپ کا اکاؤنٹ بند ہے، ذاتی معلومات ہماری ٹیم ہٹا دے گی۔' : 'Request received. Your account is closed and our team will remove your personal details.', icon: Icons.check_circle_outline)
          : ListView(padding: const EdgeInsets.all(16), children: [
              Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(ur ? 'یہ ہٹا دیا جائے گا: آپ کا نام، موبائل نمبر، ای میل، پاس ورڈ، محفوظ پتے، پسندیدہ چیزیں اور پیغامات۔' : 'Removed: your name, mobile number, email, password, saved addresses, wishlist and notifications.'),
                const SizedBox(height: 10),
                Text(ur ? 'یہ رکھا جائے گا: پرانے آرڈر اور ادائیگی کا ریکارڈ، اس پر لکھے پتے سمیت، کیونکہ دکانوں کے حساب کے لیے ضروری ہے۔' : 'Kept: records of past orders and payments, including the delivery address written on them, because shops need them for their accounts.'),
                const SizedBox(height: 10),
                Text(ur ? 'کھلے آرڈر پہلے مکمل یا منسوخ ہونے چاہئیں۔' : 'Open orders must be finished or cancelled first.'),
              ])),
              CheckboxListTile(contentPadding: EdgeInsets.zero, controlAffinity: ListTileControlAffinity.leading, value: sure, onChanged: (v) => setState(() => sure = v == true), title: Text(ur ? 'میں سمجھ گیا، یہ واپس نہیں ہو سکتا' : 'I understand this cannot be undone')),
              if (error != null) Note(error!, bad: true),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: zbRed, foregroundColor: Colors.white),
                onPressed: !sure || busy ? null : () async {
                  setState(() { busy = true; error = null; });
                  try {
                    await Api.instance.call('POST', '/auth/deletion-request', body: {});
                    if (mounted) setState(() => done = true);
                    await Api.instance.forget();
                  } catch (e) {
                    if (mounted) setState(() { error = friendlyError(e, ur: ur); busy = false; });
                  }
                },
                child: Text(ur ? 'اکاؤنٹ ختم کریں' : 'Delete my account'),
              ),
            ]),
    );
  }
}
