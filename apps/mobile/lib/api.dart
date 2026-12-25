import 'dart:convert';
import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'cart.dart';
import 'demo.dart';
import 'flags.dart';
import 'place.dart';

/// Online server, chosen at build time: flutter build apk --dart-define=API_URL=https://bazaar-api.zahi.pk
const buildApiUrl = String.fromEnvironment('API_URL', defaultValue: 'https://bazaar.zahi.pk');

/// The server the app talks to: a shop server on the WiFi (set in Account → Shop server), else the online server.
String get apiUrl => Api.instance.shopServer.value ?? buildApiUrl;

/// Accepts "192.168.1.5:47810", "http://192.168.1.5:47810/" or an https address. Plain http only for addresses
/// inside a home/shop network (192.168.x.x, 10.x.x.x, 172.16-31.x.x), never for internet addresses.
/// Returns the cleaned address, or null if it is not allowed.
String? cleanServerAddress(String input) {
  var s = input.trim();
  if (s.isEmpty) return null;
  if (!s.contains('://')) s = 'http://$s';
  final u = Uri.tryParse(s);
  if (u == null || u.host.isEmpty || (u.scheme != 'http' && u.scheme != 'https')) return null;
  if (u.scheme == 'http' && !isPrivateHost(u.host)) return null;
  final port = u.hasPort ? u.port : (u.scheme == 'http' ? 47810 : 443);
  return u.scheme == 'https' && port == 443 ? 'https://${u.host}' : '${u.scheme}://${u.host}:$port';
}

bool isPrivateHost(String h) {
  final p = h.split('.').map(int.tryParse).toList();
  if (p.length != 4 || p.any((x) => x == null || x < 0 || x > 255)) return false;
  return p[0] == 10 || (p[0] == 192 && p[1] == 168) || (p[0] == 172 && p[1]! >= 16 && p[1]! <= 31);
}

class ApiException implements Exception {
  ApiException(this.status, this.code, this.message);
  final int status;
  final String code;
  final String message;
  @override
  String toString() => message;
}

/// Thin client. The refresh token lives in Android Keystore-backed secure storage; no secret is bundled in the app.
class Api {
  Api._();
  static final Api instance = Api._();
  final _secure = const FlutterSecureStorage();
  String? _access;
  String? city; // slug
  String? cityId;
  /// Address of the shop server on the WiFi (Windows app → Shop server), or null for the online server.
  /// Goes up whenever the city changes, and whenever somebody logs in or out: screens that show either listen to these.
  final ValueNotifier<int> cityChanged = ValueNotifier<int>(0);
  final ValueNotifier<int> sessionChanged = ValueNotifier<int>(0);
  final ValueNotifier<String?> shopServer = ValueNotifier<String?>(null);

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    city = p.getString('city');
    cityId = p.getString('cityId');
    shopServer.value = p.getString('shop_server');
  }

  /// Checks that a Zahi Bazaar shop server answers at [address]. Returns an error message, or null when it is fine.
  Future<String?> testServer(String address) async {
    try {
      final r = await http.get(Uri.parse('$address/health')).timeout(const Duration(seconds: 6));
      final j = jsonDecode(r.body);
      if (r.statusCode == 200 && j is Map && j['service'] == 'zahi-bazaar-api') return null;
      return 'This address answered, but it is not a Zahi Bazaar server.';
    } catch (_) {
      return 'No answer from $address. Check that the shop computer is on, the Zahi Bazaar app shows "Shop server is running", '
          'this phone is on the same WiFi, and Windows Firewall allows Zahi Bazaar Admin (Private networks).';
    }
  }

  /// Switches to a shop server (or back to the online server with null). Login, cart and demo mode are cleared,
  /// because accounts and products on one server mean nothing on another.
  Future<void> setShopServer(String? address) async {
    _access = null;
    await _secure.delete(key: 'refresh');
    await Cart.instance.clear();
    await Demo.instance.setOn(false);
    final p = await SharedPreferences.getInstance();
    if (address == null) { await p.remove('shop_server'); } else { await p.setString('shop_server', address); }
    await p.remove('city');
    await p.remove('cityId');
    city = null;
    cityId = null;
    shopServer.value = address;
  }

  Future<void> setCity(String slug, String id) async {
    final p = await SharedPreferences.getInstance();
    await p.setString('city', slug);
    await p.setString('cityId', id);
    city = slug;
    cityId = id;
    cityChanged.value++;
    Place.instance.refresh();
    Flags.instance.refresh();
  }

  Future<bool> get loggedIn async => _access != null || (await _refreshKey()) != null;

  bool keep = true;
  String? _short;
  Future<String?> _refreshKey() async => _short ?? await _secure.read(key: 'refresh');

  Future<void> saveSession(Map<String, dynamic> t) async {
    _access = t['accessToken'] as String?;
    final r = t['refreshToken'] as String?;
    if (r == null) return;
    // "Keep me logged in" not ticked: the login lives only while the app is open
    if (keep) { _short = null; await _secure.write(key: 'refresh', value: r); } else { _short = r; await _secure.delete(key: 'refresh'); }
  }

  /// Saves the session and tells every screen that somebody has logged in.
  Future<void> login(Map<String, dynamic> t) async {
    await saveSession(t);
    sessionChanged.value++;
  }

  Future<void> logout() async {
    try { await call('POST', '/auth/logout'); } catch (_) {}
    await forget();
  }

  Future<void> forget() async {
    _access = null;
    _short = null;
    await _secure.delete(key: 'refresh');
    sessionChanged.value++;
  }

  /// Switch between the offline demo and the real server. Login and cart are cleared, because demo ids mean nothing to the server.
  Future<void> setDemo(bool value) async {
    _access = null;
    await _secure.delete(key: 'refresh');
    await Cart.instance.clear();
    await Demo.instance.reset();
    await Demo.instance.setOn(value);
    sessionChanged.value++;
  }

  Future<bool>? _refreshing;
  /// Several screens can ask at once; the refresh token works only once, so they share one refresh.
  Future<bool> _refresh() => _refreshing ??= _doRefresh().whenComplete(() => _refreshing = null);

  Future<bool> _doRefresh() async {
    if (Demo.instance.on.value) return false;
    final rt = await _refreshKey();
    if (rt == null) return false;
    final http.Response r;
    try {
      r = await http.post(Uri.parse('$apiUrl/v1/auth/refresh'),
          headers: {'content-type': 'application/json'}, body: jsonEncode({'refreshToken': rt})).timeout(const Duration(seconds: 30));
    } catch (_) {
      throw ApiException(0, 'offline', 'Could not reach the Zahi Bazaar server');
    }
    if (r.statusCode >= 500 || r.statusCode == 429) throw ApiException(0, 'offline', 'Could not reach the Zahi Bazaar server'); // a server hiccup never logs anybody out
    if (r.statusCode != 200) { await _secure.delete(key: 'refresh'); _short = null; _access = null; return false; }
    await saveSession(jsonDecode(r.body) as Map<String, dynamic>);
    return true;
  }

  Future<dynamic> call(String method, String path, {Object? body, Map<String, String>? headers, bool retry = true}) async {
    if (Demo.instance.on.value) return Demo.instance.handle(method, path, body);
    final h = <String, String>{'x-client-platform': 'android', ...?headers};
    if (body != null) h['content-type'] = 'application/json';
    if (_access != null) h['authorization'] = 'Bearer $_access';
    if (city != null) h['x-city'] = city!;
    if (cityId != null) h['x-city-id'] = cityId!;
    final req = http.Request(method, Uri.parse('$apiUrl/v1$path'))..headers.addAll(h);
    if (body != null) req.body = jsonEncode(body);
    http.Response res;
    dynamic json;
    try {
      res = await http.Response.fromStream(await req.send().timeout(const Duration(seconds: 30)));
      json = res.body.isEmpty ? <String, dynamic>{} : jsonDecode(utf8.decode(res.bodyBytes));
    } catch (_) {
      // No internet, server address not reachable yet, timeout, or a reply that is not ours: one friendly error, never raw exception text.
      throw ApiException(0, 'offline', 'Could not reach the Zahi Bazaar server');
    }
    final err = json is Map ? json['error'] : null;
    if (res.statusCode == 401 && err is Map && err['code'] == 'unauthenticated' && !path.startsWith('/auth/') && retry && await _refresh()) {
      return call(method, path, body: body, headers: headers, retry: false);
    }
    if (res.statusCode >= 400) {
      throw ApiException(res.statusCode, err is Map ? '${err['code']}' : 'error', err is Map ? '${err['message']}' : 'Request failed (${res.statusCode})');
    }
    return json;
  }
}

bool isUrdu(BuildContext c) => Localizations.localeOf(c).languageCode == 'ur';

/// A short message for people, in the app's language. Network trouble gets a friendly line instead of exception text.
String friendlyError(Object e, {required bool ur}) {
  if (e is ApiException && e.code == 'offline') {
    return ur
        ? 'سرور سے رابطہ نہیں ہو سکا۔ انٹرنیٹ چیک کریں اور تھوڑی دیر بعد دوبارہ کوشش کریں۔'
        : 'Could not connect to the server. Check your internet and try again in a moment.';
  }
  if (e is ApiException) return e.message;
  return ur ? 'کچھ غلط ہو گیا۔ دوبارہ کوشش کریں۔' : 'Something went wrong. Please try again.';
}

String rs(num? paisa) {
  final v = (paisa ?? 0) / 100;
  final s = v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);
  return 'Rs ${s.replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (m) => ',')}';
}

String mediaUrl(String? key) => key == null || Demo.instance.on.value ? '' : '$apiUrl/media/$key';

/// Product picture: from the app itself in the demo ('demo:<name>'), from the server otherwise, the logo when there is none.
class ProductImage extends StatelessWidget {
  const ProductImage(this.imageKey, {super.key, this.fit = BoxFit.cover});
  final String? imageKey;
  final BoxFit fit;
  @override
  Widget build(BuildContext context) {
    final k = imageKey;
    Widget logo() => Container(color: const Color(0xFFF3F5F8), padding: const EdgeInsets.all(24),
        child: Image.asset('assets/brand/zahi-bazaar-logo-256.png', fit: BoxFit.contain));
    if (k == null || k.isEmpty) return logo();
    if (k.startsWith('demo:')) return Image.asset('assets/demo/images/${k.substring(5)}.jpg', fit: fit, errorBuilder: (_, __, ___) => logo());
    if (Demo.instance.on.value) return logo();
    return Image.network(mediaUrl(k), fit: fit, errorBuilder: (_, __, ___) => logo(),
        loadingBuilder: (c, child, p) => p == null ? child : Container(color: const Color(0xFFF3F5F8)));
  }
}

String newIdempotencyKey() {
  final r = Random.secure();
  return List.generate(16, (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
}
