import 'dart:convert';
import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:shared_preferences/shared_preferences.dart';
import 'api.dart';

/// Offline demo mode: the app answers from demo data bundled inside the APK (assets/demo/demo-data.json),
/// captured from the real Zahi Bazaar server with the same demo shops, products, customers and orders.
/// Nothing leaves the phone, no real order is created and no password is checked against a server.
class Demo {
  Demo._();
  static final Demo instance = Demo._();

  /// True while the app shows demo data. The orange DEMO strip is shown on every screen.
  final ValueNotifier<bool> on = ValueNotifier<bool>(false);

  static const customers = ['03000000001', '03000000002'];

  Map<String, dynamic>? _data;
  Map<String, dynamic> _state = {};
  final Map<String, Map<String, dynamic>> _byVariant = {};

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    on.value = p.getBool('demo_mode') ?? false;
    final raw = p.getString('demo_state');
    _state = raw == null ? {} : jsonDecode(raw) as Map<String, dynamic>;
  }

  Future<void> setOn(bool value) async {
    final p = await SharedPreferences.getInstance();
    await p.setBool('demo_mode', value);
    on.value = value;
  }

  Future<void> _save() async => (await SharedPreferences.getInstance()).setString('demo_state', jsonEncode(_state));

  Future<Map<String, dynamic>> _d() async {
    if (_data != null) return _data!;
    _data = jsonDecode(await rootBundle.loadString('assets/demo/demo-data.json')) as Map<String, dynamic>;
    for (final prod in (_data!['products'] as Map<String, dynamic>).values) {
      // store pickup is switched off, as on the real server (Admin → On/Off switches)
      prod['deliveryOptions'] = ((prod['deliveryOptions'] as List?) ?? []).where((o) => o['method'] != 'pickup').toList();
      for (final v in (prod['variants'] as List)) {
        _byVariant[v['id'] as String] = {'product': prod['product'], 'variant': v, 'options': prod['deliveryOptions']};
      }
    }
    return _data!;
  }

  /// +923000000001 for 03000000001, 3000000001 or +92 300 0000001.
  static String normalizePhone(String s) {
    final d = s.replaceAll(RegExp(r'[^0-9]'), '');
    if (d.startsWith('92')) return '+$d';
    if (d.startsWith('0')) return '+92${d.substring(1)}';
    return '+92$d';
  }

  final Map<String, Map<String, Map<String, dynamic>>> _chats = {};   // demo conversations, forgotten when the app closes
  String? get _user => _state['user'] as String?;

  ApiException _err(int status, String code, String msg) => ApiException(status, code, msg);

  Future<dynamic> handle(String method, String path, Object? body) async {
    final d = await _d();
    final uri = Uri.parse(path);
    path = uri.path;
    final seg = uri.pathSegments;
    final b = (body as Map?)?.cast<String, dynamic>() ?? {};
    await Future<void>.delayed(const Duration(milliseconds: 150)); // feels like a real app, still instant

    if (method == 'GET' && path == '/cities') return d['cities'];
    if (method == 'GET' && path == '/home') {
      final slug = Api.instance.city;
      final home = d['home'] as Map<String, dynamic>;
      if (slug == null || slug == (home['city'] as Map)['slug']) return home;
      final city = ((d['cities'] as Map)['cities'] as List).firstWhere((c) => c['slug'] == slug, orElse: () => null);
      return {'city': city, 'comingSoon': true, 'sections': [], 'banners': [], 'localStores': [], 'officialStore': null, 'flags': {}};
    }
    if (method == 'GET' && seg.isNotEmpty && seg.first == 'search') {
      final home = d['home'] as Map<String, dynamic>;
      if (Api.instance.city != null && Api.instance.city != (home['city'] as Map)['slug']) return {'items': [], 'page': 1, 'hasMore': false};
      final q = (uri.queryParameters['q'] ?? '').trim().toLowerCase();
      final cat = uri.queryParameters['category'];
      final all = ((d['search'] as Map)['items'] as List).where((p) =>
          (cat == null || ((d['products'] as Map)[p['slug']]?['product'] as Map?)?['category_slug'] == cat) &&
          (uri.queryParameters['onSale'] != '1' || (p['price'] as num) < (p['list_price'] as num))).toList();
      final items = q.isEmpty ? all : all.where((p) => '${p['title_en']} ${p['title_ur']} ${p['store_name']}'.toLowerCase().contains(q)).toList();
      return {'items': items, 'page': 1, 'hasMore': false};
    }
    if (method == 'GET' && path == '/categories') return {'categories': d['categories']};
    if (method == 'GET' && seg.length == 3 && seg.first == 'cities') return {'areas': d['areas']};
    if (method == 'GET' && path == '/config') return {'settings': <String, dynamic>{}};
    if (method == 'GET' && seg.length == 2 && seg.first == 'stores') {
      final home = d['home'] as Map<String, dynamic>;
      final items = ((d['search'] as Map)['items'] as List).where((p) => p['store_slug'] == seg[1]).toList();
      final st = (home['localStores'] as List).where((s) => s['slug'] == seg[1]).firstOrNull ?? (seg[1] == 'official' ? home['officialStore'] : null);
      if (st == null) throw _err(404, 'not_found', 'Shop not found');
      return {'store': {...(st as Map), 'city_name': (home['city'] as Map)['name_en']}, 'products': items};
    }
    if (method == 'POST' && seg.first == 'delivery-options') {
      return {'options': {for (final v in b['variantIds'] as List) '$v': (_byVariant[v]?['options'] as List?) ?? []}};
    }
    if (method == 'GET' && seg.length == 2 && seg.first == 'products') {
      final p = (d['products'] as Map)[seg[1]];
      if (p == null) throw _err(404, 'not_found', 'Product not found');
      return p;
    }

    if (method == 'POST' && path == '/auth/login') {
      var phone = normalizePhone('${b['identifier'] ?? ''}');
      final mail = '${b['identifier'] ?? ''}'.trim().toLowerCase();
      if (mail.contains('@')) phone = '${((_state['registered'] as Map?) ?? {}).entries.where((e) => (e.value as Map)['email'] == mail).firstOrNull?.key ?? ''}';
      final known = (d['customers'] as Map).containsKey(phone) || ((_state['registered'] as Map?) ?? {}).containsKey(phone);
      if (!known) throw _err(401, 'invalid_credentials', 'Demo: log in with 03000000001 or 03000000002 (any password), or create a new demo account.');
      _state['user'] = phone;
      await _save();
      return {'accessToken': 'demo-$phone', 'refreshToken': 'demo', 'mfaRequired': false};
    }
    if (method == 'POST' && path == '/auth/register') {
      final phone = normalizePhone('${b['phone'] ?? ''}');
      final name = '${b['fullName'] ?? ''}'.trim();
      if (phone.length != 13 || name.isEmpty) throw _err(400, 'bad_request', 'Enter your name and a mobile number like 03XX XXXXXXX.');
      if ('${b['password'] ?? ''}'.length < 8) throw _err(400, 'bad_request', 'Password must be at least 8 characters.');
      final reg = ((_state['registered'] as Map?) ?? {}).cast<String, dynamic>();
      reg[phone] = {'full_name': name, 'email': '${b['email'] ?? ''}'.trim().toLowerCase()};
      _state['registered'] = reg;
      _state['user'] = phone;
      await _save();
      return {'accessToken': 'demo-$phone', 'refreshToken': 'demo', 'mfaRequired': false};
    }
    if (method == 'POST' && path == '/auth/logout') {
      _state.remove('user');
      await _save();
      return {};
    }

    final user = _user;
    final cust = user == null ? null : (d['customers'] as Map)[user] as Map?;
    final mine = ((((_state['orders'] as Map?) ?? {})[user]) as List?) ?? [];
    if (method == 'GET' && path == '/auth/me') {
      if (user == null) throw _err(401, 'unauthenticated', 'Please log in');
      return {'user': {'full_name': (cust?['user'] as Map?)?['full_name'] ?? (_state['registered'] as Map?)?[user]?['full_name'] ?? 'Demo', 'phone': user, 'email': (_state['registered'] as Map?)?[user]?['email']}, 'roles': []};
    }
    if (method == 'POST' && path == '/orders/track') {
      final g = [for (final l in ((_state['orders'] as Map?) ?? {}).values) ...(l as List)].where((o) => (o['summary'] as Map)['order_number'] == b['orderNumber']).firstOrNull;
      if (g == null) throw _err(404, 'not_found', 'No order was found with this order number and mobile number');
      return g['detail'];
    }
    if (method == 'GET' && path == '/me/addresses') {
      if (user == null) throw _err(401, 'unauthenticated', 'Please log in');
      return {'addresses': cust?['addresses'] ?? []};
    }
    if (method == 'GET' && path == '/orders') {
      if (user == null) throw _err(401, 'unauthenticated', 'Please log in');
            Map<String, dynamic> row(Map o, Map? det) => {...o.cast<String, dynamic>(),
            'item_titles': [for (final i in (det?['items'] as List?) ?? []) i['title_snapshot'] ?? i['title']],
            'stores': ((det?['sellerOrders'] as List?) ?? []).map((s) => s['store_name']).toSet().join(', '),
            'shipment_statuses': [for (final s in (det?['sellerOrders'] as List?) ?? []) s['status']]};
      return {'orders': [for (final o in mine) row(o['summary'] as Map, o['detail'] as Map),
        for (final o in (cust?['orders'] as List?) ?? []) row(o as Map, (cust?['orderDetails'] as Map?)?[o['id']] as Map?)]};
    }
    if (method == 'GET' && seg.length == 2 && seg.first == 'orders') {
      if (user == null) throw _err(401, 'unauthenticated', 'Please log in');
      final own = mine.where((o) => (o['summary'] as Map)['id'] == seg[1]);
      if (own.isNotEmpty) return own.first['detail'];
      final det = (cust?['orderDetails'] as Map?)?[seg[1]];
      if (det == null) throw _err(404, 'not_found', 'Order not found');
      return det;
    }

    if (seg.first == 'chats') {
      if (user == null) throw _err(401, 'unauthenticated', 'Please log in');
      final rooms = _chats.putIfAbsent(user, () => {});
      if (seg.length == 1 && method == 'GET') return {'chats': [for (final r in rooms.values) if ((r['messages'] as List).isNotEmpty) {'id': r['storeSlug'], 'name': r['name'], 'unread': 0, 'last_text': (r['messages'] as List).last['body'], 'last_at': (r['messages'] as List).last['created_at'], 'blocked': r['blocked']}]};
      final slug = seg.length == 1 ? '${b['storeSlug']}' : seg[1];
      final shop = [...(d['home'] as Map)['localStores'] as List, (d['home'] as Map)['officialStore']].where((x) => x != null && x['slug'] == slug).firstOrNull as Map?;
      if (shop == null) throw _err(404, 'not_found', 'Shop not found');
      final room = rooms.putIfAbsent(slug, () => {'shop': false, 'blocked': false, 'blockedByMe': false, 'name': shop['name'], 'storeSlug': slug, 'messages': <Map<String, dynamic>>[]});
      if (seg.length == 1) return {'id': slug};
      if (seg.length == 3) return {'blocked': room['blocked'] = b['blocked'] == true, 'blockedByMe': room['blockedByMe'] = b['blocked'] == true};
      final list = room['messages'] as List<Map<String, dynamic>>;
      if (method == 'GET') return {...room, 'messages': [...list.where((x) => (x['id'] as int) > (int.tryParse(uri.queryParameters['after'] ?? '') ?? 0))]};
      if (room['blocked'] == true) throw _err(403, 'forbidden', 'You blocked this shop. Unblock it to write.');
      final msg = {'id': list.length + 1, 'from_shop': false, 'body': '${b['body']}', 'created_at': DateTime.now().toUtc().toIso8601String()};
      list.add(msg);
      return {'message': msg};
    }

    if (method == 'POST' && (path == '/checkout/quote' || path == '/checkout/place')) {
      final quote = _quote(b);
      if (path == '/checkout/quote') return {'quote': quote};
      if (user == null) throw _err(401, 'unauthenticated', 'Please log in or create an account to order');
      return _place(b, quote, d);
    }
    throw _err(404, 'not_found', 'This screen is not part of the demo yet');
  }

  Map<String, dynamic> _quote(Map<String, dynamic> b) {
    final items = (b['items'] as List?) ?? [];
    if (items.isEmpty) throw _err(400, 'bad_request', 'Your cart is empty');
    if (b['addressId'] == null) {
      final g = (b['guest'] as Map?) ?? {};
      if ('${g['name'] ?? ''}'.trim().isEmpty || '${g['phone'] ?? ''}'.trim().isEmpty || '${g['line1'] ?? ''}'.trim().isEmpty) {
        throw _err(400, 'bad_request', 'Enter your name, mobile number and address');
      }
    }
    final groups = <String, Map<String, dynamic>>{};
    for (final it in items) {
      final x = _byVariant[it['variantId']];
      if (x == null) throw _err(409, 'unavailable', 'An item in your cart is no longer available. Remove it and try again.');
      final v = x['variant'] as Map, prod = x['product'] as Map;
      final qty = (it['qty'] as num).toInt();
      if (qty > (v['available'] as num)) throw _err(409, 'out_of_stock', '${prod['title_en']}: only ${v['available']} left');
      final unit = ((v['sale_price'] ?? v['price']) as num).toInt();
      final key = '${prod['store_id']}|${it['method']}';
      final g = groups.putIfAbsent(key, () => {'method': it['method'], 'storeName': prod['store_name'], 'storeId': prod['store_id'],
          'options': x['options'], 'itemsTotal': 0, 'lines': <Map<String, dynamic>>[]});
      g['itemsTotal'] = (g['itemsTotal'] as int) + unit * qty;
      (g['lines'] as List).add({'title': prod['title_en'], 'qty': qty, 'unit': unit, 'variantId': v['id']});
    }
    var grand = 0, goods = 0, delivery = 0;
    final shipments = <Map<String, dynamic>>[];
    for (final g in groups.values) {
      final opt = ((g['options'] as List?) ?? []).firstWhere((o) => o['method'] == g['method'], orElse: () => null);
      if (opt == null) throw _err(409, 'method_unavailable', 'This delivery option is not available for ${g['storeName']}');
      final free = opt['freeAbove'] != null && (g['itemsTotal'] as int) >= (opt['freeAbove'] as num);
      final ship = free ? 0 : (opt['charge'] as num).toInt();
      grand += (g['itemsTotal'] as int) + ship;
      goods += g['itemsTotal'] as int;
      delivery += ship;
      shipments.add({...g, 'shipping': ship});
    }
    return {'shipments': shipments, 'itemsTotal': goods, 'shippingTotal': delivery, 'discountTotal': 0, 'taxTotal': 0, 'grandTotal': grand};
  }

  Future<Map<String, dynamic>> _place(Map<String, dynamic> b, Map<String, dynamic> q, Map<String, dynamic> d) async {
    final r = Random();
    final now = DateTime.now();
    final number = 'DEMO-${now.millisecondsSinceEpoch.toString().substring(5)}';
    final id = 'demo-order-${now.microsecondsSinceEpoch}';
    final sellerOrders = <Map<String, dynamic>>[];
    var i = 0;
    for (final s in q['shipments'] as List) {
      i++;
      final total = (s['itemsTotal'] as int) + (s['shipping'] as int);
      sellerOrders.add({'id': '$id-$i', 'sub_number': '$number-$i', 'status': 'pending', 'delivery_method': s['method'],
        'items_total': s['itemsTotal'], 'shipping_charge': s['shipping'], 'cod_amount': total, 'store_name': s['storeName'],
        'confirmationCode': '${1000 + r.nextInt(9000)}'});
    }
    final summary = {'id': id, 'order_number': number, 'status': 'pending', 'grand_total': q['grandTotal'],
      'payment_method': b['paymentMethod'] ?? 'cod', 'placed_at': now.toUtc().toIso8601String(), 'shipments': sellerOrders.length};
    final detail = {'order': {...summary, 'items_total': (q['shipments'] as List).fold<int>(0, (a, s) => a + (s['itemsTotal'] as int))},
      'sellerOrders': sellerOrders, 'events': [],
      'items': [for (final (k, s) in (q['shipments'] as List).indexed) for (final l in s['lines'] as List)
        {'id': '$id-${l['variantId']}', 'seller_order_id': '$id-${k + 1}', 'title_snapshot': l['title'], 'qty': l['qty'], 'line_total': (l['unit'] as int) * (l['qty'] as int)}]};
    final user = _user!, orders = ((_state['orders'] as Map?) ?? {}).cast<String, dynamic>();
    orders[user] = [{'summary': summary, 'detail': detail}, ...((orders[user] as List?) ?? [])];
    _state['orders'] = orders;
    await _save();
    return {'orderId': id, 'orderNumber': number};
  }

  /// Wipes demo orders and logins made on this phone (the bundled demo data stays).
  Future<void> reset() async {
    _state = {};
    await _save();
  }
}
