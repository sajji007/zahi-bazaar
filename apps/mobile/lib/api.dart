import 'dart:convert';
import 'dart:math';
import 'package:flutter/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'cart.dart';
import 'demo.dart';

/// API base URL is chosen at build time: flutter build apk --dart-define=API_URL=https://api.bazaar.zahi.pk
const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'https://api.bazaar.zahi.pk');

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

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    city = p.getString('city');
    cityId = p.getString('cityId');
  }

  Future<void> setCity(String slug, String id) async {
    final p = await SharedPreferences.getInstance();
    await p.setString('city', slug);
    await p.setString('cityId', id);
    city = slug;
    cityId = id;
  }

  Future<bool> get loggedIn async => _access != null || (await _secure.read(key: 'refresh')) != null;

  Future<void> saveSession(Map<String, dynamic> t) async {
    _access = t['accessToken'] as String?;
    if (t['refreshToken'] != null) await _secure.write(key: 'refresh', value: t['refreshToken'] as String);
  }

  Future<void> logout() async {
    try { await call('POST', '/auth/logout'); } catch (_) {}
    _access = null;
    await _secure.delete(key: 'refresh');
  }

  /// Switch between the offline demo and the real server. Login and cart are cleared, because demo ids mean nothing to the server.
  Future<void> setDemo(bool value) async {
    _access = null;
    await _secure.delete(key: 'refresh');
    await Cart.instance.clear();
    await Demo.instance.reset();
    await Demo.instance.setOn(value);
  }

  Future<bool> _refresh() async {
    if (Demo.instance.on.value) return false;
    final rt = await _secure.read(key: 'refresh');
    if (rt == null) return false;
    final r = await http.post(Uri.parse('$apiUrl/v1/auth/refresh'),
        headers: {'content-type': 'application/json'}, body: jsonEncode({'refreshToken': rt}));
    if (r.statusCode != 200) { await _secure.delete(key: 'refresh'); _access = null; return false; }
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

String newIdempotencyKey() {
  final r = Random.secure();
  return List.generate(16, (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
}
