import 'dart:convert';
import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:geolocator/geolocator.dart';
import 'api.dart';

/// The customer's area (mohalla) inside the chosen city. Shops deliver per area, so home delivery
/// can only be shown once it is known.
class Place extends ChangeNotifier {
  Place._();
  static final Place instance = Place._();
  List<Map<String, dynamic>> areas = [];
  Map<String, dynamic>? _area;
  String? _loadedFor;

  Map<String, dynamic>? get area => _area != null && _area!['city'] == Api.instance.city ? _area : null;
  String? get areaId => area?['id'] as String?;

  Future<void> load() async {
    final raw = (await SharedPreferences.getInstance()).getString('area');
    _area = raw == null ? null : jsonDecode(raw) as Map<String, dynamic>;
  }

  Future<void> refresh() async {
    final city = Api.instance.city;
    if (city == null || _loadedFor == '$city|$apiUrl' && areas.isNotEmpty) return;
    try {
      areas = ((await Api.instance.call('GET', '/cities/$city/areas'))['areas'] as List).cast<Map<String, dynamic>>();
      _loadedFor = '$city|$apiUrl';
    } catch (_) {
      areas = [];
    }
    notifyListeners();
  }

  static double _km(Position at, Map<String, dynamic> p) {
    final la = double.parse('${p['latitude']}'), lo = double.parse('${p['longitude']}');
    return sqrt(pow(la - at.latitude, 2) + pow((lo - at.longitude) * cos(at.latitude * pi / 180), 2)) * 111;
  }

  static Map<String, dynamic>? _nearest(Position at, List<Map<String, dynamic>> list, double within) {
    final near = list.where((x) => x['latitude'] != null && x['longitude'] != null && _km(at, x) <= within).toList()..sort((a, b) => _km(at, a).compareTo(_km(at, b)));
    return near.firstOrNull;
  }

  /// The nearest open town (within 40 km) and, when the mohallas are on the map, the nearest mohalla (within 3 km).
  /// Worked out on this phone; the position is not sent anywhere. Gives back 'ok', 'no_gps' or 'far'.
  Future<String> findMe() async {
    Position at;
    try {
      var may = await Geolocator.checkPermission();
      if (may == LocationPermission.denied) may = await Geolocator.requestPermission();
      if (may == LocationPermission.denied || may == LocationPermission.deniedForever || !await Geolocator.isLocationServiceEnabled()) return 'no_gps';
      at = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)));
    } catch (_) {
      return 'no_gps';
    }
    final cities = ((await Api.instance.call('GET', '/cities'))['cities'] as List).cast<Map<String, dynamic>>();
    final c = _nearest(at, cities.where((x) => const ['soft_launch', 'active'].contains(x['launch_state'])).toList(), 40);
    if (c == null) return 'far';
    if (Api.instance.city != c['slug']) await Api.instance.setCity(c['slug'] as String, c['id'] as String);
    await refresh();
    final a = _nearest(at, areas, 3);
    if (a != null) await choose(a['id'] as String);
    return 'ok';
  }

  Future<void> choose(String? id) async {
    final a = areas.where((x) => x['id'] == id).firstOrNull;
    _area = a == null ? null : {...a, 'city': Api.instance.city};
    final p = await SharedPreferences.getInstance();
    if (_area == null) {
      await p.remove('area');
    } else {
      await p.setString('area', jsonEncode(_area));
    }
    notifyListeners();
  }
}

/// Orders placed without an account, remembered on this phone so they can be opened again.
class GuestOrders {
  static Future<List<Map<String, dynamic>>> all() async =>
      (jsonDecode((await SharedPreferences.getInstance()).getString('guest_orders') ?? '[]') as List).cast<Map<String, dynamic>>();
  static Future<void> remember(String number, String phone) async {
    final list = [
      {'n': number, 'phone': phone, 'at': DateTime.now().toIso8601String()},
      ...(await all()).where((o) => o['n'] != number),
    ].take(20).toList();
    await (await SharedPreferences.getInstance()).setString('guest_orders', jsonEncode(list));
  }
}
