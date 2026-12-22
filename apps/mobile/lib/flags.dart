import 'dart:async';
import 'dart:convert';
import 'package:flutter/widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api.dart';
import 'demo.dart';

/// Show/hide switches from Super Admin → Feature Manager. Read from the server at start, every minute and whenever
/// the app comes back to the screen, so a switch takes effect without a new app version.
class Flags with WidgetsBindingObserver {
  Flags._();
  static final Flags instance = Flags._();
  final ValueNotifier<Map<String, bool>> values = ValueNotifier<Map<String, bool>>({});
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
    _timer = Timer.periodic(const Duration(minutes: 1), (_) => refresh());
    unawaited(refresh());
  }

  Future<void> refresh() async {
    if (Demo.instance.on.value) { values.value = {'guest_checkout': true, 'store_pickup': false}; return; }
    try {
      final r = await Api.instance.call('GET', '/flags');
      final m = ((r as Map)['flags'] as Map).map((k, v) => MapEntry('$k', v == true));
      values.value = m;
      (await SharedPreferences.getInstance()).setString('flags', jsonEncode(m));
    } catch (_) { /* keep the last known switches */ }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) { if (state == AppLifecycleState.resumed) refresh(); }

  void dispose() { _timer?.cancel(); WidgetsBinding.instance.removeObserver(this); }
}
