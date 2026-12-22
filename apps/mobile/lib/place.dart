import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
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
