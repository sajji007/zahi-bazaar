// The customer blocks a shop in the chat and lifts it again, on a small phone with large letters, in both languages.
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:zahi_bazaar/api.dart';
import 'package:zahi_bazaar/demo.dart';
import 'package:zahi_bazaar/screens/chat.dart';

void main() {
  for (final en in const [true, false]) {
    testWidgets('block and unblock a shop, ${en ? 'en' : 'ur'}', (t) async {
      t.view.physicalSize = const Size(320, 640);
      t.view.devicePixelRatio = 1;
      t.platformDispatcher.textScaleFactorTestValue = 1.3;
      addTearDown(t.view.reset);
      addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
      SharedPreferences.setMockInitialValues({});
      late String id;
      await t.runAsync(() async {
        await Demo.instance.load();
        await Demo.instance.setOn(true);
        await Api.instance.call('POST', '/auth/login', body: {'identifier': en ? '03000000001' : '03000000002', 'password': 'x'});
        final shop = ((await Api.instance.call('GET', '/home'))['localStores'] as List).first['slug'];
        id = '${(await Api.instance.call('POST', '/chats', body: {'storeSlug': shop}))['id']}';
        await Api.instance.call('POST', '/chats/$id', body: {'body': 'Is this available?'});
      });
      Future<void> settle() async { for (var i = 0; i < 6; i++) { await t.pump(const Duration(milliseconds: 200)); } }
      await t.pumpWidget(MaterialApp(
        locale: Locale(en ? 'en' : 'ur'), supportedLocales: const [Locale('en'), Locale('ur')],
        localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
        home: ChatScreen(id: id),
      ));
      await settle();
      expect(find.byType(TextField), findsOneWidget);
      Future<void> press(Finder f) async { await t.tap(f); await settle(); expect(t.takeException(), isNull); }
      final menu = find.byIcon(Icons.adaptive.more), yes = find.widgetWithText(FilledButton, en ? 'Block' : 'بلاک کریں');
      // changing one's mind changes nothing
      await press(menu);
      await press(find.text(en ? 'Block this shop' : 'دکان کو بلاک کریں'));
      await press(find.text(en ? 'Cancel' : 'نہیں'));
      expect(find.byType(TextField), findsOneWidget);
      await press(menu);
      await press(find.text(en ? 'Block this shop' : 'دکان کو بلاک کریں'));
      await press(yes);
      expect(find.byType(TextField), findsNothing);
      expect(find.textContaining(en ? 'You blocked this shop' : 'آپ نے اس دکان کو بلاک کیا ہے'), findsOneWidget);
      await press(find.widgetWithText(TextButton, en ? 'Unblock' : 'بلاک ختم کریں'));
      expect(find.byType(TextField), findsOneWidget);
      await t.pumpWidget(const SizedBox());
      await t.runAsync(() => Demo.instance.setOn(false));
    });
  }
}
