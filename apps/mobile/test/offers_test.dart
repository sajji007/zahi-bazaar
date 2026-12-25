// The offers of a shop and the facts of an item on a small phone, with large letters, in both languages: nothing may overflow.
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zahi_bazaar/flags.dart';
import 'package:zahi_bazaar/screens/offers.dart';

void main() {
  const item = {'id': '1', 'slug': 'a', 'title_en': 'Phone back cover with a long name', 'title_ur': 'موبائل کور', 'price': 35000, 'image_key': null};
  for (final lang in const ['en', 'ur']) {
    testWidgets('coupons, deals, marks and table fit 320 px in $lang', (t) async {
      t.view.physicalSize = const Size(320, 1600);
      t.view.devicePixelRatio = 1;
      t.platformDispatcher.textScaleFactorTestValue = 1.3;
      addTearDown(t.view.reset);
      addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
      Flags.instance.values.value = {'verified_badge': true};
      await t.pumpWidget(MaterialApp(
        locale: Locale(lang), supportedLocales: const [Locale('en'), Locale('ur')],
        localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
        home: Scaffold(body: ListView(padding: const EdgeInsets.all(16), children: const [
          CouponTicket({'id': 'c', 'kind': 'percentage', 'value_bps': 1000, 'min_order': 100000, 'max_discount': 50000, 'ends_at': '2027-01-15T18:59:00Z', 'store_name': 'Demo Mobile Zone'}),
          CouponTicket({'id': 'd', 'kind': 'free_delivery', 'min_order': 0}, collected: true),
          DealBox({'qty': 3, 'price': 180000, 'items': [item, item, item, item]}),
          Marks({'condition': 'used', 'pta': 'approved', 'warranty': {'kind': 'company', 'months': 12}}, promise: true, days: 7),
          SpecTable({'brand': {'name': 'Samsung', 'slug': 'samsung'}, 'specs': [{'en': 'Battery', 'ur': 'بیٹری', 'value': '24 hours with the case, very long text here'}]}),
          FollowButton(slug: 'x', followers: 12, following: false), CheckedShop(), RemindButton(productId: 'p'),
        ])),
      ));
      await t.pump(const Duration(milliseconds: 300));
      expect(t.takeException(), isNull);
      expect(find.text(lang == 'en' ? 'Any 3 for Rs 1,800' : 'کوئی بھی 3، صرف Rs 1,800'), findsOneWidget);
      expect(find.text(lang == 'en' ? 'Yours' : 'مل گیا'), findsOneWidget);
      expect(find.text(lang == 'en' ? '1 year company warranty' : '1 سال کمپنی کی وارنٹی'), findsOneWidget);
    });
  }
}
