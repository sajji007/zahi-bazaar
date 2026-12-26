import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zahi_bazaar/flags.dart';
import 'package:zahi_bazaar/google_login.dart';
import 'package:zahi_bazaar/screens/auth.dart';

void main() {
  test('the fingerprint is the one the server expects', () {
    // the example of RFC 7636, appendix B
    expect(GoogleLogin.fingerprint('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
    expect(RegExp(r'^[A-Za-z0-9_-]{43}$').hasMatch(GoogleLogin.word()), isTrue);
  });
  for (final lang in const ['en', 'ur']) {
    testWidgets('the login page offers Google only when switched on, and fits, in $lang', (t) async {
      t.view.physicalSize = const Size(320, 640);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      Flags.instance.google.value = false;
      Flags.instance.values.value = {'google_login': true};
      await t.pumpWidget(MaterialApp(locale: Locale(lang), supportedLocales: const [Locale('en'), Locale('ur')],
          localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate], home: const AuthScreen()));
      final button = find.text(lang == 'en' ? 'Continue with Google' : 'گوگل سے جاری رکھیں');
      expect(button, findsNothing);
      Flags.instance.google.value = true;
      await t.pump();
      expect(button, findsOneWidget);
      Flags.instance.values.value = {'google_login': false};
      await t.pump();
      expect(button, findsNothing);
      expect(t.takeException(), isNull);
      Flags.instance.google.value = false;
    });
  }
}
