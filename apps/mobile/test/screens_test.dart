// Opens the main screens in the offline demo on a small phone, with normal and with large letters: nothing may overflow or throw.
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:zahi_bazaar/api.dart';
import 'package:zahi_bazaar/cart.dart';
import 'package:zahi_bazaar/demo.dart';
import 'package:zahi_bazaar/flags.dart';
import 'package:zahi_bazaar/labels.dart';
import 'package:zahi_bazaar/main.dart';
import 'package:zahi_bazaar/root.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:zahi_bazaar/screens/auth.dart';
import 'package:zahi_bazaar/screens/more.dart';
import 'package:zahi_bazaar/screens/product.dart';
import 'package:zahi_bazaar/widgets.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    // real letters instead of the test font's wide squares
    final root = Platform.environment['FLUTTER_ROOT'];
    final f = File('$root/bin/cache/artifacts/material_fonts/Roboto-Regular.ttf');
    if (root != null && f.existsSync()) {
      final bytes = ByteData.sublistView(f.readAsBytesSync());
      await (FontLoader('Roboto')..addFont(Future.value(bytes))).load();
    }
  });

  setUpAll(() async {
    // the app's own letters, so a word that does not fit shows up here
    for (final (family, files) in const [('Anek', ['Anek-400', 'Anek-600', 'Anek-700', 'Anek-800']), ('ZahiNastaliq', ['ZahiNastaliq-400', 'ZahiNastaliq-700'])]) {
      final l = FontLoader(family);
      for (final n in files) {
        l.addFont(Future.value(ByteData.sublistView(File('assets/fonts/$n.ttf').readAsBytesSync())));
      }
      await l.load();
    }
  });

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    RootScreen.tab.value = 0;
    localeNotifier.value = const Locale('en');
    await Demo.instance.load();
    await Demo.instance.reset();
    await Demo.instance.setOn(true);
    await Cart.instance.clear();
  });

  for (final scale in [1.0, 1.3]) {
    testWidgets('main screens on a small phone, letters x$scale', (t) async {
      t.view.physicalSize = const Size(360, 660);
      t.view.devicePixelRatio = 1;
      t.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(t.view.reset);
      addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
      await t.runAsync(() async {
        final kpt = ((await Api.instance.call('GET', '/cities'))['cities'] as List).firstWhere((c) => c['slug'] == 'khairpur-tamewali');
        await Api.instance.setCity('khairpur-tamewali', kpt['id'] as String);
        final p = await Api.instance.call('GET', '/products/${((await Api.instance.call('GET', '/search?q=sugar'))['items'] as List).first['slug']}');
        final v = (p['variants'] as List).first;
        await Cart.instance.add(CartLine(variantId: v['id'] as String, qty: 2, method: 'seller_delivery', title: 'Sugar 1 kg', unitPrice: 16000, storeName: 'Demo Kiryana Store'));
      });
      Future<void> wait() async {
        for (var i = 0; i < 12; i++) {
          await t.pump(const Duration(milliseconds: 200));
        }
      }

      await t.pumpWidget(const ZahiBazaarApp());
      await wait();
      expect(find.byType(NavigationBar), findsOneWidget);
      expect(find.byType(Slider2), findsWidgets);
      for (final i in [1, 2, 3, 4, 0]) {
        RootScreen.tab.value = i;
        await wait();
        if (i == 2) expect(find.text('Create an account to order'), findsOneWidget); // no order without an account
        if (i == 2) expect(find.textContaining('Place order'), findsNothing);
      }
      await setAppLanguage('ur');
      await wait();
      expect(find.text('کیٹیگریز'), findsWidgets);
      await t.pumpWidget(const SizedBox());
      await t.pump(const Duration(minutes: 2));
    });
  }

  test('demo: collecting from the shop is switched off', () async {
    for (final p in (await Api.instance.call('GET', '/search?q='))['items'] as List) {
      final o = (await Api.instance.call('GET', '/products/${p['slug']}'))['deliveryOptions'] as List;
      expect(o.any((x) => x['method'] == 'pickup'), isFalse);
      expect(o, isNotEmpty, reason: '${p['title_en']} cannot be ordered');
    }
  });

  test('an app older than the server supports is asked to update', () {
    expect(Flags.older('1.0.9', '1.1.0'), isTrue);
    expect(Flags.older('1.1.0', '1.1.0'), isFalse);
    expect(Flags.older('1.10.0', '1.9.5'), isFalse);
    expect(Flags.older('1.1', '2'), isTrue);
  });

  test('only items that may go back and are left are offered for return', () {
    final r = returnable([
      {'id': 'a', 'qty': 2, 'returned_qty': 1, 'cancelled_qty': 0, 'returnable': true},
      {'id': 'b', 'qty': 1, 'returned_qty': 1, 'returnable': true},
      {'id': 'c', 'qty': 1, 'returnable': false},
    ].map((e) => e.cast<String, dynamic>()).toList());
    expect(r.map((i) => i['id']), ['a']);
  });

  testWidgets('return, help and update screens open on a small phone', (t) async {
    t.view.physicalSize = const Size(360, 660);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(home: ReturnScreen(sellerOrderId: 'x', items: [{'id': 'a', 'title_snapshot': 'A very long product name that needs two lines', 'qty': 3, 'returnable': true}])));
    expect(find.text('Send request'), findsOneWidget);
    await t.tap(find.byTooltip('One less'));
    await t.pump();
    expect(find.text('2'), findsOneWidget);
    await t.pumpWidget(const MaterialApp(home: UpdateScreen('Please update')));
    expect(find.text('Update'), findsOneWidget);
  });

  for (final size in const [Size(320, 568), Size(360, 660), Size(800, 1280)]) {
    testWidgets('login, new account, email and item screens fit ${size.width.toInt()} px in both languages', (t) async {
      t.view.physicalSize = size;
      t.view.devicePixelRatio = 1;
      t.platformDispatcher.textScaleFactorTestValue = 1.2;
      addTearDown(t.view.reset);
      addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
      late String slug;
      await t.runAsync(() async {
        await Api.instance.setCity('khairpur-tamewali', 'x');
        slug = ((await Api.instance.call('GET', '/search?q=sugar'))['items'] as List).first['slug'] as String;
      });
      for (final lang in const ['en', 'ur']) {
        for (final w in [const AuthScreen(), const AuthScreen(register: true), const ForgotScreen(), const EmailScreen(email: 'a.very.long.address@example-company.com.pk', sent: true), const EmailScreen(), ProductScreen(key: ValueKey(lang), slug: slug)]) {
          await t.pumpWidget(MaterialApp(key: UniqueKey(), locale: Locale(lang), supportedLocales: const [Locale('en'), Locale('ur')], localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate], home: w));
          for (var i = 0; i < 8; i++) {
            await t.pump(const Duration(milliseconds: 200));
          }
          expect(t.takeException(), isNull, reason: '$w $lang');
        }
        expect(find.text(lang == 'en' ? 'Buy now' : 'ابھی خریدیں'), findsOneWidget);
      }
      await t.pumpWidget(const SizedBox());
      await t.pump(const Duration(minutes: 1));
    });
  }

  test('demo: a new account is made with an email and opens again with it', () async {
    await Api.instance.call('POST', '/auth/register', body: {'fullName': 'New One', 'email': 'New@Example.com', 'phone': '03007654321', 'password': 'Bazaar2026'});
    await Api.instance.call('POST', '/auth/logout');
    await Api.instance.call('POST', '/auth/login', body: {'identifier': 'new@example.com', 'password': 'Bazaar2026'});
    expect((await Api.instance.call('GET', '/auth/me'))['user']['full_name'], 'New One');
    expect(() => Api.instance.call('POST', '/auth/login', body: {'identifier': 'nobody@example.com', 'password': 'x'}), throwsA(isA<ApiException>()));
  });

  test('orders are put in the right group', () {
    expect(orderGroup({'status': 'x', 'shipment_statuses': ['pending', 'delivered']}), 'wait');
    expect(orderGroup({'status': 'x', 'shipment_statuses': ['out_for_delivery']}), 'way');
    expect(orderGroup({'status': 'x', 'shipment_statuses': ['delivered', 'cancelled']}), 'done');
    expect(orderGroup({'status': 'cancelled'}), 'back');
  });

  test('order steps', () {
    expect(orderSteps('out_for_delivery', 'seller_delivery', false).$2, 3);
    final (steps, at) = orderSteps('ready_for_pickup', 'pickup', false);
    expect(steps, ['Ordered', 'Accepted', 'Ready', 'Collected']);
    expect(at, 2);
    expect(orderSteps('cancelled', 'pickup', false).$2, -1);
    expect(etaText({'etaMinutes': 120}, false), 'about 2 hours');
    expect(whatsappLink('0300 1234567', 'a b'), 'https://wa.me/923001234567?text=a%20b');
  });

  test('demo: no order without an account; with one it can be tracked, and lists show what was bought', () async {
    final v = ((await Api.instance.call('GET', '/products/${((await Api.instance.call('GET', '/search?q=sugar'))['items'] as List).first['slug']}'))['variants'] as List).first;
    final body = {'items': [{'variantId': v['id'], 'qty': 1, 'method': 'seller_delivery'}], 'paymentMethod': 'cod', 'guest': {'name': 'Test', 'phone': '03001112223', 'line1': 'Main Bazaar'}};
    await expectLater(Api.instance.call('POST', '/checkout/place', body: body), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'unauthenticated')));
    await Api.instance.call('POST', '/auth/login', body: {'identifier': '03000000001', 'password': 'x'});
    final placed = await Api.instance.call('POST', '/checkout/place', body: body);
    final o = await Api.instance.call('POST', '/orders/track', body: {'orderNumber': placed['orderNumber'], 'phone': '03001112223'});
    expect((o['items'] as List).first['title_snapshot'], 'Sugar 1 kg');
    final list = (await Api.instance.call('GET', '/orders?limit=50'))['orders'] as List;
    expect(list.first['item_titles'], isNotEmpty);
    expect((await Api.instance.call('GET', '/search?category=grocery'))['items'], isNotEmpty);
  });
}
