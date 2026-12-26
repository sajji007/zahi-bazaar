import 'dart:async';
import 'dart:convert';
import 'package:flutter/widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api.dart';
import 'demo.dart';

/// Show/hide switches from Super Admin → Feature Manager. Read from the server at start, every three minutes while it is in front, and whenever
/// the app comes back to the screen, so a switch takes effect without a new app version.
class Flags with WidgetsBindingObserver {
  Flags._();
  static final Flags instance = Flags._();
  final ValueNotifier<Map<String, bool>> values = ValueNotifier<Map<String, bool>>({});
  /// Set when Settings Center → "Minimum Android app version" is newer than this app: the message to show.
  final ValueNotifier<String?> mustUpdate = ValueNotifier<String?>(null);
  static const appVersion = '1.7.0', appBuild = 19;
  /// Whether the server can send codes by email (forgotten password, confirming an address).
  final ValueNotifier<bool> emailCodes = ValueNotifier<bool>(false);
  /// Whether the owner's Google keys are on the server (log in with Google).
  final ValueNotifier<bool> google = ValueNotifier<bool>(false);
  static bool older(String a, String b) {
    List<int> n(String s) => [for (final p in s.split('+').first.split('.')) int.tryParse(p) ?? 0];
    final x = n(a), y = n(b);
    for (var i = 0; i < 3; i++) {
      final p = i < x.length ? x[i] : 0, q = i < y.length ? y[i] : 0;
      if (p != q) return p < q;
    }
    return false;
  }

  Timer? _timer;

  /// True unless the switch is off. Unknown switches count as on, so nothing disappears by accident.
  bool on(String key) => values.value[key] != false;

  /// True only when the server has said so (for things that must not be offered by accident).
  bool surelyOn(String key) => values.value[key] == true;

  Future<void> start() async {
    try {
      final p = await SharedPreferences.getInstance();
      final saved = p.getString('flags');
      if (saved != null) values.value = (jsonDecode(saved) as Map).map((k, v) => MapEntry('$k', v == true));
    } catch (_) {}
    WidgetsBinding.instance.addObserver(this);
    _timer = Timer.periodic(const Duration(minutes: 3), (_) { if (WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) refresh(); });
    unawaited(refresh());
  }

  Future<void> refresh() async {
    if (Demo.instance.on.value) { values.value = {'guest_checkout': false, 'store_pickup': false}; mustUpdate.value = null; emailCodes.value = false; google.value = false; return; }
    try {
      final r = await Api.instance.call('GET', '/config?city=${Api.instance.city ?? ''}');
      final m = ((r as Map)['flags'] as Map).map((k, v) => MapEntry('$k', v == true));
      values.value = m;
      emailCodes.value = r['emailCodes'] == true;
      google.value = r['google'] is Map;
      final set = (r['settings'] as Map?) ?? {};
      final min = '${set['mobile.min_supported_version'] ?? ''}';
      mustUpdate.value = min.isNotEmpty && older(appVersion, min) ? '${set['mobile.force_update_message_en'] ?? 'Please update the app.'}' : null;
      (await SharedPreferences.getInstance()).setString('flags', jsonEncode(m));
    } catch (_) { /* keep the last known switches */ }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) { if (state == AppLifecycleState.resumed) refresh(); }

  void dispose() { _timer?.cancel(); WidgetsBinding.instance.removeObserver(this); }
}
