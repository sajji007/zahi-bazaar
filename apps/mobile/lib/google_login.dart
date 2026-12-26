import 'dart:convert';
import 'dart:math';
import 'package:crypto/crypto.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:url_launcher/url_launcher.dart';
import 'api.dart';
import 'demo.dart';
import 'flags.dart';

/// Log in with Google in the phone's own browser (Google does not allow it inside an app's window). The app sends only the fingerprint of a secret word along;
/// the browser comes back with a one-time code (zahibazaar://login), and only this app, which knows the word, can turn it into a login.
class GoogleLogin with WidgetsBindingObserver {
  GoogleLogin._();
  static final GoogleLogin instance = GoogleLogin._();
  static const _back = MethodChannel('zahi/login'), _store = FlutterSecureStorage(), _key = 'google_word';
  final ValueNotifier<Object?> problem = ValueNotifier<Object?>(null);
  final ValueNotifier<bool> busy = ValueNotifier<bool>(false);

  static bool get offered => Flags.instance.google.value && Flags.instance.surelyOn('google_login') && !Demo.instance.on.value && Api.instance.shopServer.value == null;
  static String word() { final r = Random.secure(); return base64Url.encode(List<int>.generate(32, (_) => r.nextInt(256))).replaceAll('=', ''); }
  static String fingerprint(String word) => base64Url.encode(sha256.convert(utf8.encode(word)).bytes).replaceAll('=', '');

  void start() { WidgetsBinding.instance.addObserver(this); finish(); }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) { if (state == AppLifecycleState.resumed) finish(); }

  Future<bool> open() async {
    problem.value = null;
    final w = word();
    await _store.write(key: _key, value: w);
    try { return await launchUrl(Uri.parse('$buildApiUrl/login/google?app=${fingerprint(w)}'), mode: LaunchMode.externalApplication); } catch (_) { return false; }
  }

  /// Looks whether the browser has just come back with a code. A code nobody here asked for is dropped.
  Future<void> finish() async {
    String? code;
    try { code = await _back.invokeMethod<String>('take'); } catch (_) { return; }
    if (code == null) return;
    final w = await _store.read(key: _key);
    if (w == null) return;
    await _store.delete(key: _key);
    busy.value = true;
    try {
      final r = await Api.instance.call('POST', '/auth/google/claim', body: {'code': code, 'secret': w});
      Api.instance.keep = true;
      await Api.instance.login(r as Map<String, dynamic>);
    } catch (e) { problem.value = e; }
    busy.value = false;
  }
}
