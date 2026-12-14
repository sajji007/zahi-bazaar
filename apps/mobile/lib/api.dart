import 'dart:convert';
import 'dart:math';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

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

  Future<bool> _refresh() async {
    final rt = await _secure.read(key: 'refresh');
    if (rt == null) return false;
    final r = await http.post(Uri.parse('$apiUrl/v1/auth/refresh'),
        headers: {'content-type': 'application/json'}, body: jsonEncode({'refreshToken': rt}));
    if (r.statusCode != 200) { await _secure.delete(key: 'refresh'); _access = null; return false; }
    await saveSession(jsonDecode(r.body) as Map<String, dynamic>);
    return true;
  }

  Future<dynamic> call(String method, String path, {Object? body, Map<String, String>? headers, bool retry = true}) async {
    final h = <String, String>{'x-client-platform': 'android', ...?headers};
    if (body != null) h['content-type'] = 'application/json';
    if (_access != null) h['authorization'] = 'Bearer $_access';
    if (city != null) h['x-city'] = city!;
    if (cityId != null) h['x-city-id'] = cityId!;
    final req = http.Request(method, Uri.parse('$apiUrl/v1$path'))..headers.addAll(h);
    if (body != null) req.body = jsonEncode(body);
    final res = await http.Response.fromStream(await req.send().timeout(const Duration(seconds: 30)));
    final dynamic json = res.body.isEmpty ? <String, dynamic>{} : jsonDecode(utf8.decode(res.bodyBytes));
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

String rs(num? paisa) {
  final v = (paisa ?? 0) / 100;
  final s = v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);
  return 'Rs ${s.replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (m) => ',')}';
}

String mediaUrl(String? key) => key == null ? '' : '$apiUrl/media/$key';

String newIdempotencyKey() {
  final r = Random.secure();
  return List.generate(16, (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
}
